# UTAC QA Calendar (QMS-CASS) — คู่มือนักพัฒนา

เอกสารอ้างอิงทางเทคนิคสำหรับการพัฒนา ตรวจสอบ และส่งมอบ **UTAC QA Calendar (QMS-CASS)** รวมสถาปัตยกรรม การตั้งค่าในเครื่อง สัญญาข้อมูล กฎธุรกิจ ขั้นตอนปล่อยระบบ ความปลอดภัย และการแก้ปัญหา

> **แหล่งข้อมูลจริง:** ข้อมูลด้านล่างอธิบายตามไฟล์ใน repository ปัจจุบัน (`src/`, `worker/`, `migrations/`, `wrangler.toml`, `package.json`) ไม่ได้ยืนยันสถานะของบัญชี Cloudflare หรือการใช้งานจริง
>
> **ขอบเขตการทำงาน:** `wrangler.toml` ตั้งค่า Worker ที่เสิร์ฟ static assets และเชื่อม D1 ไม่มีการตั้งค่า Cloudflare Pages หรือ CI/CD ใน repository นี้ การ push Git ไม่ได้เรียก `wrangler deploy` โดยอัตโนมัติ

## สารบัญ

1. [ภาพรวมสถาปัตยกรรม](#1-ภาพรวมสถาปัตยกรรม)
2. [แผนที่ repository](#2-แผนที่-repository)
3. [พัฒนาในเครื่อง](#3-พัฒนาในเครื่อง)
4. [การเริ่มแอปและวงจรข้อมูล](#4-การเริ่มแอปและวงจรข้อมูล)
5. [สัญญาฐานข้อมูลและ API](#5-สัญญาฐานข้อมูลและ-api)
6. [กฎธุรกิจ](#6-กฎธุรกิจ)
7. [แนวทางแก้ไขและเพิ่มฟีเจอร์](#7-แนวทางแก้ไขและเพิ่มฟีเจอร์)
8. [ตรวจสอบ Migration และปล่อยระบบ](#8-ตรวจสอบ-migration-และปล่อยระบบ)
9. [ความปลอดภัยและขอบเขตข้อมูล](#9-ความปลอดภัยและขอบเขตข้อมูล)
10. [แก้ปัญหาที่พบบ่อย](#10-แก้ปัญหาที่พบบ่อย)
11. [แผนที่อ่านโค้ด](#11-แผนที่อ่านโค้ด)
12. [เอกสารที่เกี่ยวข้อง](#12-เอกสารที่เกี่ยวข้อง)

---

## 1. ภาพรวมสถาปัตยกรรม

QMS-CASS เป็นระบบวางแผนและติดตามการตรวจประเมินผ่านเว็บ ครอบคลุม `UTL1`, `UTL2`, `UTL2A`, `UTL2B`, `UTL3`, `UTL3A` และ `UTL3T` รองรับการจัดตาราง บันทึกนัดหมาย ผลตรวจ ตารางค้นหา แดชบอร์ดสรุป Manage วันหยุด/ข้อจำกัด และ History

| ชั้น | การใช้งาน |
|---|---|
| ส่วนหน้า | React 19 + TypeScript สร้าง bundle ด้วย Vite สถานะและการทำงานหลักอยู่ใน `src/useScheduler.ts` |
| รันไทม์ | Cloudflare Worker entry `worker/index.ts` เสิร์ฟ assets จาก `dist` และจัดการ `/api/*` |
| จัดเก็บข้อมูล | Cloudflare D1 binding `DB`; เปลี่ยนแปลง schema ผ่าน `migrations/` |
| cache ในเบราว์เซอร์ | snapshot ใน `localStorage` ช่วยโหลดข้อมูลเร็วขึ้น แต่ไม่ใช่แหล่งข้อมูลหลักหลังโหลด API สำเร็จ |

```mermaid
flowchart LR
  Browser[React UI] --> Hook[useScheduler: state, rules, actions]
  Hook --> Client[src/api.ts]
  Client --> Worker[Cloudflare Worker: worker/index.ts]
  Worker --> D1[(Cloudflare D1)]
  Worker --> Assets[dist static assets]
  Browser --> Cache[localStorage snapshot]
```

เส้นทางขณะใช้งานจริงคือ เบราว์เซอร์ → Worker → D1 ส่วนการซิงก์ source และ deploy ของนักพัฒนาเป็นอีกเส้นทางหนึ่ง และจะไม่เกิดขึ้นโดยอัตโนมัติเมื่อ push Git

## 2. แผนที่ repository

| พาธ | หน้าที่ |
|---|---|
| `src/main.tsx`, `src/App.tsx` | mount SPA และเลือกแสดง Login หรือแอปหลัก |
| `src/useScheduler.ts` | hook กลาง: state, navigation, filter, validation, mutation และ callback ของ ViewModel (`VM`) |
| `src/types.ts` | domain types, normalization, ตรวจ required fields, คำนวณสถานะ และ helper ของ metric |
| `src/data.ts`, `src/holidays.ts` | ค่าเริ่มต้น/initial state และกฎข้อจำกัดของปฏิทิน |
| `src/api.ts` | API client และ payload type ของฝั่งหน้า |
| `src/utils/authClient.ts` | login, restore session/logout, สมัคร และเปลี่ยนรหัสผ่าน |
| `src/components/` | Schedule, Table, Summary, Manage, History และฟอร์ม/modal ที่ใช้ร่วมกัน |
| `worker/index.ts` | auth/session, route `/api/*`, SQL กับ D1, static asset fallback และตรวจ origin |
| `migrations/*.sql` | migration ของ D1 ตามลำดับ ปัจจุบันตั้งแต่ `0001_init.sql` ถึง `0019_remove_demo_users.sql` |
| `wrangler.toml` | ชื่อ Worker, `ASSETS` binding สำหรับ `dist` และ `DB` binding สำหรับ `calendar-qa-db` |
| `scripts/` | สคริปต์ช่วยเหลือของ repository |
| `docs/` | เอกสารผู้ใช้ นักพัฒนา และ IT handover |
| `dist/` | ผลลัพธ์ build ของ Vite ที่ Worker เสิร์ฟ |

## 3. พัฒนาในเครื่อง

### 3.1 ติดตั้งและเลือกโหมด

ใช้ Node.js ที่เข้ากันได้กับ `package-lock.json` จาก root ของ repository:

```bash
npm ci
```

สคริปต์ใน `package.json` ปัจจุบันมีดังนี้:

| สคริปต์ | คำสั่ง | ใช้งาน |
|---|---|---|
| `npm run dev` | `vite` | แก้ frontend/layout เร็ว ไม่ได้ทดสอบ Worker หรือ D1 API |
| `npm run dev:worker` | `npm run build && wrangler dev` | พัฒนาแบบ end-to-end กับ Worker และ local D1 |
| `npm run migrate:local` | `wrangler d1 migrations apply calendar-qa-db --local` | ใช้ migration ตามลำดับกับ local D1 |
| `npm run migrate:remote` | `wrangler d1 migrations apply calendar-qa-db --remote` | ใช้ migration กับ D1 remote ตาม `wrangler.toml` ต้องได้รับอนุมัติ |
| `npm run lint` | `oxlint` | ตรวจ static |
| `npm run build` | `tsc -b && vite build` | type-check และสร้าง `dist/` |
| `npm run deploy` | `npm run build && wrangler deploy` | build และ deploy Worker + assets ไม่ได้ apply migration |

ปัจจุบันไม่มีสคริปต์ `test` การตรวจจึงเป็น lint, build และทดสอบด้วยตนเองในเครื่อง

### 3.2 โหมด frontend อย่างเดียว

```bash
npm run dev
```

ใช้สำหรับแก้ component และ layout **ห้าม**ใช้ยืนยัน authentication, `/api/state` หรือการบันทึกข้อมูล เพราะ auth fallback ของ Vite จะจำลองผู้ใช้ใน browser storage เมื่อ Worker API ใช้ไม่ได้

### 3.3 โหมด Worker + local D1

1. ตรวจ binding ใน `wrangler.toml` และหลีกเลี่ยง `--remote` สำหรับงานในเครื่อง
2. ใช้ migration กับ local D1:

   ```bash
   npm run migrate:local
   ```

3. หากทดสอบการสมัครสมาชิกในเครื่อง ให้สร้างไฟล์ `.dev.vars` ที่ root ซึ่งไม่ถูก commit:

   ```dotenv
   REGISTRATION_CODE=test-only-code
   ```

4. เริ่ม Worker dev server:

   ```bash
   npm run dev:worker
   ```

`dev:worker` จะ build ก่อนแล้วเรียก `wrangler dev`; Wrangler จะพิมพ์ URL/port ที่ใช้จริงใน terminal

> ห้ามใส่ registration code จริง, Cloudflare token, ข้อมูลลูกค้า หรือ credential ลง `.dev.vars`, source code, log หรือ screenshot ที่จะ commit

## 4. การเริ่มแอปและวงจรข้อมูล

1. `src/main.tsx` mount `<App />` ลงใน `#root`
2. `src/App.tsx` เรียก `useScheduler()` และเลือกแสดง Login หรือแอปตาม `loading`, `showLogin`, `showApp` และ tab ปัจจุบัน
3. `initialState()` ใน `src/data.ts` โหลดค่าเริ่มต้นและ browser snapshot โดยเดือน/ปีมาจากเวลาปัจจุบันผ่าน `getCurrentCalendarDefaults(new Date())`
4. `useScheduler()` เรียก `authClient.getSession()`; ในโหมด Worker session จะถูกตรวจกับ HttpOnly cookie และ D1
5. เมื่อ session ใช้ได้จึงเรียก `api.fetchState()` หรือ `GET /api/state`
6. Worker อ่าน engineers, plants, orders, assignments, comments, activity, options และ holidays จาก D1 แล้วคืน JSON
7. Frontend normalize ข้อมูลด้วย helper เช่น `normalizeAssignment()` และ `normalizeSite()` ก่อนอัปเดต state/ViewModel
8. browser snapshot ช่วย hydrate ข้อมูล แต่หลัง `/api/state` สำเร็จ **D1 คือแหล่งข้อมูลหลัก**

หากเปิดหน้าแล้วข้อมูลว่างหรือเกินไป ให้ตรวจว่าใช้ `npm run dev` หรือ `npm run dev:worker`, ยืนยันสถานะ login และดู Network/Console ของ `/api/auth/session` และ `/api/state`

## 5. สัญญาฐานข้อมูลและ API

### 5.1 ตาราง

ไฟล์ migration คือแหล่งอ้างอิง schema ปัจจุบันใช้ตารางเหล่านี้:

| ตาราง | Primary key | หน้าที่ / ความสัมพันธ์ |
|---|---|---|
| `assignments` | `id` | นัดหมาย/ตรวจรายวัน เชื่อม `engineers.id` ผ่าน `eng` และ `orders.id` ผ่าน `order_id` เก็บไซต์ ลูกค้า purpose ผลตรวจ และเวลา นัดหลายวันเป็นหลายแถว |
| `orders` | `id` | ข้อมูล order/customer/product ที่ assignments เชื่อมถึง |
| `engineers` | `id` | ข้อมูลผู้ตรวจ/host พร้อม role, department และ sub-departments |
| `comments` | `id` | ความคิดเห็น เชื่อม `assignments.id` ผ่าน `assignment_id` |
| `plants` | `id` | ข้อมูลแผนก/ไซต์หลัก |
| `active_plants` | `plant_id` | สถานะเปิดใช้งานของแต่ละ plant |
| `options` | `(category, value)` | ตัวเลือก dropdown และ metadata สีไซต์ |
| `custom_holidays` | `date` | วันหยุด shutdown วันงด CS วันทำงาน override และรายชื่อไซต์ที่ล็อก |
| `activity` | `id` | ประวัติกิจกรรม พร้อม action/entity/date/note/timestamp |
| `users` | `id` | username, password hash/salt, ชื่อ และ role |
| `sessions` | `token_hash` | session ฝั่ง server ที่อ้าง user ID แบบตรรกะ (migration ไม่ได้ประกาศ FK) |

ชื่อเก่าอย่าง `appointments`, `qms_hosts`, `company_holidays` และ `activity_logs` **ไม่ใช่ตารางในปัจจุบัน**

ให้อ่านไฟล์ใน `migrations/` ตามลำดับเลข migration ภายหลังเพิ่ม purpose/results/timestamps, options, users/sessions, holiday locks, site normalization และล้างคอลัมน์ legacy **ห้ามแก้ migration ที่ถูกใช้งานไปแล้ว** ให้เพิ่มไฟล์เลขถัดไป (หลัง `0019` เช่น `0020_...sql`) สำหรับการเปลี่ยนแปลงต่อไป

### 5.2 API

ฝั่งหน้าเรียก route same-origin จาก `src/api.ts`; `worker/index.ts` จัดการ `/api/*`

| กลุ่ม route | method / หน้าที่ | สิทธิ์ |
|---|---|---|
| `/api/auth/*` | ตรวจ session, login, logout, สมัคร, เปลี่ยนรหัสผ่าน | login/register/reset เป็น POST สาธารณะ; session/logout ใช้ cookie; สมัครต้องใช้ `REGISTRATION_CODE` |
| `/api/state` | GET รวมข้อมูลเริ่มต้นของแอป | ต้องยืนยันตัวตน |
| `/api/assignments` | GET/POST; รายการ PUT/DELETE | ต้องยืนยันตัวตน |
| `/api/orders`, `/api/engineers` | อ่าน/สร้าง/แก้/ลบข้อมูลหลักตาม route ที่มี | ต้องยืนยันตัวตน |
| `/api/comments`, `/api/activity` | สร้าง comment/activity; ลบ comment | ต้องยืนยันตัวตน |
| `/api/options` | เพิ่ม/ลบ option; เรียงลำดับด้วย PUT | ต้องยืนยันตัวตน |
| `/api/holidays` | GET/POST/DELETE; ลบหลายรายการและ reset ปี | ต้องยืนยันตัวตน |
| `/api/plants` | อ่าน/เปลี่ยนสถานะ active และจัดการข้อมูลที่เกี่ยวข้อง | ต้องยืนยันตัวตน |

วงจรการบันทึก: **UI → client state/API helper → Worker route same-origin → prepared statement ไป D1 → บันทึก activity หาก handler รองรับ → อัปเดต state/UI** ตรวจ handler เฉพาะจุดก่อนสมมติว่าทุกการแก้ไขมี validation หรือ logging เหมือนกัน ใช้ `DB.prepare(...).bind(...)` สำหรับค่าจากผู้ใช้ ห้ามต่อ string SQL กับข้อมูลที่ผู้ใช้ป้อน

## 6. กฎธุรกิจ

### 6.1 ไซต์และข้อมูลนัดหมาย

- ไซต์หลักมี 7 ค่า: `UTL1`, `UTL2`, `UTL2A`, `UTL2B`, `UTL3`, `UTL3A`, `UTL3T` ใช้ `normalizeSite()` / `normalizeSites()` สำหรับข้อมูล legacy
- CS (Customer Audit) และ IA (Internal Audit) มี required fields ต่างกัน ตรวจ `isAppointmentFormIncomplete()` และ `getMissingFields()` ใน `src/types.ts` ก่อนเปลี่ยน validation
- นัดหมายหลายวันโดยทั่วไปเป็นหลายแถวใน `assignments` ที่เชื่อมด้วย `seriesId` / `groupId` การแก้หรือลบต้องรองรับทั้งแบบวันเดียวและทั้งชุด
- dropdown บางฟิลด์เก็บหลายค่าด้วย ` / ` ให้รักษาความเข้ากันได้กับข้อมูลเดิมที่เป็นค่าเดียว
- optimistic UI ไม่ได้พิสูจน์ว่า D1 บันทึกสำเร็จ ให้ตรวจแถบ warning, Network, Worker logs และฐานข้อมูล

### 6.2 สถานะและสีที่คำนวณ

| สถานะ | สี | สรุปเงื่อนไข |
|---|---|---|
| Incomplete Data | แดง | ข้อมูลที่ต้องกรอกยังไม่ครบ |
| New Data | ม่วง | ข้อมูลครบและอยู่ในช่วงอายุรายการใหม่ |
| Updated Data | น้ำเงิน | ข้อมูลครบและแก้ไขล่าสุดตามลำดับความสำคัญของ resolver |
| Pending Result | เหลือง/อำพัน | วันตรวจผ่านแล้วแต่ผลยัง pending หลังพ้นช่วงเวลา |
| Complete Data | เขียว | ข้อมูลครบและไม่เข้าเงื่อนไข new/updated/pending |

สถานะคำนวณจาก `resolveAuditStatus()` และ helper ใน `src/types.ts` พื้นการ์ดใช้สีอ่อนตามสถานะ ส่วนแถบด้านซ้ายเป็น **สีของไซต์** ซึ่งกำหนดผ่าน `options` ให้ปรับ Schedule, Table, การ์ดแบบ compact/mobile, legend และเอกสารให้ตรงกัน และยึด resolver ใน source เมื่อสีไม่ตรงที่คาด

### 6.3 กฎของวันในปฏิทิน

กฎอยู่ใน `custom_holidays` และตีความใน `src/holidays.ts`:

- **Public Holiday:** ปิดทั้ง CS และ IA ในวันนั้น
- **No Customer Audits:** ปิด CS แต่ IA ยังลงได้
- **Shutdown Plant:** ปิด CS; IA ได้เฉพาะไซต์ที่ไม่ได้ถูกล็อกตามกฎนี้
- **Working Day:** override วันหยุดตามปฏิทินให้ลงตารางได้

การแก้ holiday เปลี่ยนเฉพาะ record ของกฎ ไม่แปลง assignment เดิมเป็นรายการวันหยุด รุ่นนี้ยังไม่มี Excel/CSV holiday import ใน UI ส่วน XLSX export ใช้ผลจาก Table ที่ถูกกรองอยู่ในขณะนั้น

## 7. แนวทางแก้ไขและเพิ่มฟีเจอร์

### 7.1 ปรับหน้าจอที่มีอยู่

1. ระบุหน้าจอใน `src/App.tsx` และ component ที่ render
2. ตรวจ props ของ `VM` และ callback ที่ใช้ และดูว่าประกาศไว้ใน `useScheduler()` ตรงไหน
3. แก้ markup/interaction ใน component, แก้ state/action ใน hook, เก็บกฎร่วมไว้ใน domain helper
4. ตรวจ desktop, layout แคบ, loading/empty/error, keyboard/focus และ cursor

### 7.2 เพิ่ม field ในนัดหมาย

ทำครบทุกชั้น:

1. เพิ่ม field ใน `Assignment` / `CreateDraft` / `EditDraft` ที่ `src/types.ts`
2. เพิ่มค่า default และ hydration ใน `src/data.ts` และ `src/useScheduler.ts`
3. เพิ่ม control ใน `AppointmentFormFields.tsx` ให้ครบ CS/IA และ create/edit
4. เพิ่ม validation/normalization ใน domain helper และระบุว่าข้อมูลขาดแล้วต้องเปลี่ยนสถานะ incomplete หรือไม่
5. เพิ่ม serialization/deserialization ใน `src/api.ts` และ `worker/index.ts`
6. เพิ่ม migration ใหม่ด้วยเลขถัดไป และทดสอบกับ local D1 ที่มีข้อมูลเดิม
7. นำ field ไปยัง card/detail, filter, Table, Summary/export และ History ตามความเกี่ยวข้อง
8. อัปเดตคู่มือผู้ใช้และนักพัฒนาหาก workflow หรือ data contract เปลี่ยน

ห้ามเพิ่ม field ในฟอร์มโดยลืม API/DB ห้ามแก้ migration เก่า และห้ามทำให้แถวเดิมที่ field ใหม่ยังว่างอ่านไม่ได้

### 7.3 เพิ่ม API endpoint

1. กำหนด request/response type และเพิ่ม client method ใน `src/api.ts`
2. เพิ่ม route ใน `handleApi()` ใน `worker/index.ts` โดยตรวจ method, payload, session, ownership/authorization และ error
3. ใช้ prepared statement และ bind ค่าที่มาจากผู้ใช้
4. หากเปลี่ยน schema ให้เพิ่ม migration ใหม่และทดสอบในเครื่องก่อน

### 7.4 เปลี่ยนสีสถานะ

- เงื่อนไขสถานะและ `STATUS_COLOR_MAP` อยู่ใน `src/types.ts`
- helper พื้น/สีการ์ดอยู่ใน `src/useScheduler.ts`
- แถบด้านซ้ายแทนไซต์ ไม่ใช่สถานะตรวจ
- ปรับ Schedule, Table, การ์ดแบบ compact/mobile, legend และเอกสารให้ตรงกัน

### 7.5 ปรับวันหยุดหรือ Excel export

- วันหยุด: แก้ Manage/`HolidaysPanel.tsx`, `src/holidays.ts`, validation ตอนสร้าง/แก้ใน `useScheduler.ts` และ handler ของ `custom_holidays` ใน Worker/D1 ให้ครบ
- export: แก้ใน `TableView.tsx` และ `SummaryDashboard.tsx` โดยแพ็กเกจ XLSX ถูกโหลดแบบ lazy ตรวจ filter ปัจจุบัน, ช่วงปี, จำนวนไซต์, ลำดับคอลัมน์ และเปิดไฟล์ที่ export ได้จริง

## 8. ตรวจสอบ Migration และปล่อยระบบ

### 8.1 ก่อนส่งงาน

```bash
npm run lint
npm run build
```

จากนั้นทดสอบด้วยตนเองบน local Worker + D1 ตามส่วนที่แก้:

- login, refresh, logout และ session หากแตะ auth
- สร้าง/แก้/ลบ CS และ IA
- required field, draft ที่ยังไม่ครบ, นัดหลายวัน/series และกฎวันหยุด
- QMS host/engineer, filter, ความสอดคล้อง Schedule/Table, Summary, History และ export ตามขอบเขต
- การตอบกลับ Network/Console และว่าข้อมูลยังอยู่หลัง reload ใน local D1

ใน change/PR ให้ระบุไฟล์ที่เปลี่ยน, กฎที่ได้รับผล, migration ใหม่ (ถ้ามี), วิธีตรวจ และความเสี่ยงที่เหลือ ห้ามแนบ secret หรือข้อมูลลูกค้าจริง

### 8.2 Migration และ release

1. ใช้เลข migration ถัดไปและตั้งชื่อให้สื่อความหมาย เขียน SQL ที่รองรับข้อมูลเดิม
2. ใช้ `npm run migrate:local` ตรวจข้อมูลก่อน/หลัง และลอง CRUD บน `npm run dev:worker`
3. ผ่าน code review และได้รับอนุมัติจาก QA/Data Owner สำหรับการเปลี่ยน schema
4. แยก migration remote ออกจาก deploy โค้ด ใช้ `npm run migrate:remote` เฉพาะในช่วงเปลี่ยนแปลงที่อนุมัติและหลังทำ backup
5. IT operator ยืนยันบัญชี Cloudflare/Worker เป้าหมายแล้วรัน `npm run deploy`
6. หลัง deploy ตรวจ Worker logs, login, `/api/state`, การบันทึก, กฎวันหยุด, filter/export ของ Table และ History บันทึก commit/version และผลตรวจ
7. หากมีปัญหา ให้หยุดการเปลี่ยนข้อมูลและทำตาม rollback/recovery ใน handover การย้อน Worker code กับการจัดการ D1 เป็นคนละขั้นตอน การย้อนโค้ดไม่ได้ย้อน migration

ไม่มีการประกาศ staging environment ใน `wrangler.toml` การทดสอบในเครื่องไม่ใช่ staging และห้ามใช้ production D1 เพื่อทดสอบ

## 9. ความปลอดภัยและขอบเขตข้อมูล

- API ที่ไม่ใช่ public ต้องมี session ที่ถูกต้อง ระบบใช้ HttpOnly cookie `qa_session` และ token hash ฝั่ง server ใน `sessions` โดยปกติ 12 ชั่วโมง หรือ 30 วันเมื่อเลือก Remember Me
- เบราว์เซอร์ไม่ได้เก็บ server session token ของ production ใน localStorage ส่วน auth fallback ของ Vite ใช้ browser storage จำลองผู้ใช้ ห้ามถือว่าเป็นระบบยืนยันตัวตน production
- รหัสผ่านถูก hash พร้อม salt ของแต่ละผู้ใช้ใน Worker และการเปลี่ยนรหัสผ่านจะลบ session ที่ใช้งานอยู่ของผู้ใช้นั้น
- การสมัครสาธารณะต้องใช้ `REGISTRATION_CODE` ซึ่งเก็บเป็น Cloudflare secret ห้าม commit หรือส่งไปใน bundle ของเบราว์เซอร์
- route ของ API ตรวจ session การซ่อน tab ใน UI ไม่ใช่การบังคับสิทธิ์ ต้องตรวจ server-side ก่อนพึ่งพาการจำกัดตาม role
- Worker ปฏิเสธ request ข้าม origin ด้วย Origin และ Fetch Metadata ตรวจซ้ำเมื่อเปลี่ยนโดเมนหรือ proxy
- ประเด็นที่รอ IT ทบทวน ได้แก่ การบังคับ role ฝั่ง server วงจรบัญชี/Registration code ความแข็งแรงและวิธีเก็บรหัสผ่าน และข้อมูล `calendar_qa_snapshot` ใน localStorage ที่ไม่ถูกลบตอน sign-out ในโค้ดปัจจุบัน
- ห้าม log credential, cookie, session token, registration code หรือข้อมูลลูกค้าที่ไม่จำเป็น

## 10. แก้ปัญหาที่พบบ่อย

| อาการ | ตรวจ/แก้ไข |
|---|---|
| เปิดหน้าแล้วข้อมูลว่างหรือเกินไป | ตรวจว่ารัน `npm run dev` หรือ `npm run dev:worker`; Vite-only ไม่ได้ใช้ Worker/D1 แบบ production |
| Login ได้แต่ API ตอบ 401 | ตรวจ session cookie, origin, วันหมดอายุ, การตรวจ session ของ Worker และเวลาระบบ |
| กด Save แล้วข้อมูลหายหลัง reload | ตรวจแถบ warning, Network response, Worker logs และ local D1; optimistic UI ไม่ใช่หลักฐานว่าบันทึกสำเร็จ |
| dropdown ไม่มีตัวเลือกหรือมีค่าเก่า | ตรวจ dynamic options และ assignment ที่ยังใช้ค่าเดิม; localStorage snapshot ไม่ใช่ข้อมูลหลักหลังโหลด API |
| ลงตารางไม่ได้ในบางวันหรือบางไซต์ | เปิด Manage → Holidays ตรวจ rule ของวันนั้น รวมถึงนัดซ้ำและ validation วันที่ |
| สีสถานะการ์ดไม่ตรงคาด | ตรวจ `resolveAuditStatus()`, required fields, created/updated timestamps, วันตรวจ, ผลตรวจ และข้อมูลใน D1 |
| หาเมนูนำเข้าวันหยุดไม่พบหรือเจอ error | รุ่นนี้ไม่มี holiday CSV/XLSX import ให้เพิ่ม/แก้ใน Manage → Holidays หรือ `/api/holidays` ห้ามแก้ production D1 โดยตรงโดยไม่มีแผนและ backup |
| Worker แจ้งไม่มี D1 binding/migration/tables | ตรวจ binding `DB`, ชื่อ/ID ฐานข้อมูล, สถานะ migration และลำดับ migration ใน Wrangler environment ที่ถูกต้อง |
| ส่งออก XLSX ไม่ได้ | อนุญาตดาวน์โหลดสำหรับ origin ของระบบ ตรวจ download panel ลองกรองให้เหลือข้อมูลน้อยลง และดู console/XLSX code |
| TypeScript build ไม่ผ่าน | อ่าน diagnostic แรกจาก `npm run build` แล้วจัด domain types, `VM` inference และ API payload ให้ตรงกัน |
| หน้าเว็บขึ้นแต่ API โหลดไม่ได้ | ตรวจ `/api/state`, session, Worker logs และ D1 binding; 401 คือ auth/session, 5xx ชี้ไปที่ Worker หรือฐานข้อมูล |

## 11. แผนที่อ่านโค้ด

| ต้องการเข้าใจ/แก้ | เริ่มอ่าน |
|---|---|
| การ render และ navigation ของแอป | `src/App.tsx`, `src/components/Header.tsx` |
| state เริ่มต้น, login และ hydration | `src/data.ts`, `src/useScheduler.ts`, `src/utils/authClient.ts` |
| สร้าง/แก้/ลบ appointment | `AppointmentFormFields.tsx`, `CreateModal.tsx`, `EditModal.tsx`, `EditScopeModal.tsx`, `useScheduler.ts`, `api.ts`, `worker/index.ts` |
| กฎวันหยุด | `src/holidays.ts`, `HolidaysPanel.tsx`, `Admin.tsx`, `useScheduler.ts`, `worker/index.ts` |
| สีสถานะและสีไซต์ | `src/types.ts`, `src/useScheduler.ts`, `Schedule.tsx`, `TableView.tsx` |
| Excel export | `TableView.tsx`, `SummaryDashboard.tsx` |
| schema ของ D1 | `migrations/` ตามลำดับเลข |
| การปฏิบัติงานและความเป็นเจ้าของ production | [IT Engineering Handover](./HANDOVER.md) |

## 12. เอกสารที่เกี่ยวข้อง

- [คู่มือสถาปัตยกรรมและนักพัฒนาแบบสองภาษา (HTML)](./developer-guide.html)
- [Developer Guide ภาษาอังกฤษ (Markdown)](./developer-guide.md)
- [คู่มือนักพัฒนาภาษาไทย](./Developer-workflows.md) และ [แบบมีภาพประกอบ](./Developer-workflows.html)
- [คู่มือผู้ใช้ภาษาไทย/อังกฤษ](./User-manual.md)
- [Workflow ผู้ใช้ภาษาไทย](./User-workflows.md)
- [IT Engineering Handover](./HANDOVER.md)
- [ดัชนีเอกสาร](./index.md)

**revision:** 2026-11-27 · รวบรวมจากคู่มือ HTML, คู่มือนักพัฒนาภาษาไทย, IT handover และการตั้งค่าจริงใน repository การตั้งค่า Cloudflare live และความเป็นเจ้าของ operation ไม่ได้ตรวจสอบแยกต่างหาก
