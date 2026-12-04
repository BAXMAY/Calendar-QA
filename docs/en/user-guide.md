# User Guide

How to plan Customer Audits (CA) and Internal Audits (IA) in UTAC QA Calendar (QMS-CASS), shown in the app as **Calendar Auditor**, record their results, maintain the data behind them, and report on them. Part one explains how the calendar works. Part two gives step-by-step tasks for each role. Every step has a picture: the red box shows where to look, and its number matches the step.

> [!NOTE]
> Section titles name who usually does a task. Only **Manage** is limited, to **Admin** accounts. Follow your team's approval rules before you change shared data.

## 1. Before you start

### 1.1 Browser

Use a current **Microsoft Edge** (UTAC standard) or **Google Chrome** in a standard window.

- Avoid InPrivate or Incognito windows; you will have to sign in again every time.
- Do not set the browser to clear cookies and site data on exit, or you will have to sign in every time.
- Allow downloads from the app so Excel (`.xlsx`) and CSV exports can be saved.

### 1.2 Sign in

1. Enter your **User ID** and **Password**.

   ![The sign-in screen with the User ID and Password boxes marked.](../images/steps/en/signin-1-fields.webp)

2. Select **Sign in**.

   ![The Sign in button marked.](../images/steps/en/signin-2-button.webp)

3. **Schedule** opens on the current month. Your session ends when you close the browser, and after 12 hours at most.

   ![Schedule open on the current month after signing in.](../images/steps/en/signin-3-schedule.webp)

> [!NOTE]
> There is no **Sign up**. An **Admin** creates accounts in **Manage → User & Role**. Ask your QA Admin if you need an account.

**Change your password**

1. On the sign-in screen, select **Change password**.

   ![The Change password link on the sign-in screen.](../images/steps/en/password-1-link.webp)

2. Enter your User ID, your current password, and the new password twice. The new password needs at least 8 characters.

   ![The Change password form with its fields marked.](../images/steps/en/password-2-fields.webp)

3. Select **Change password**, then sign in with the new password. Changing it ends every session for your account.

   ![The Change password button marked.](../images/steps/en/password-3-submit.webp)

> [!NOTE]
> There is no "forgot password" link. If you forget your password, ask your QA Admin to set a new one in **Manage → User & Role**.
>
> After 5 wrong passwords in a row, your account is locked for 15 minutes. Wait 15 minutes, or ask your QA Admin to set a new password, which also unlocks it.

### 1.3 Find your way around

The top bar holds the pages and your account. The numbers in the picture match the table.

![The app header with numbered marks on each page tab and button.](../images/steps/en/header-overview.webp)

| No. | Button | What it does |
|---|---|---|
| 1 | **Schedule** | The calendar, with **Week / Month / Year** views, sidebar filters, **Incomplete Appointments**, and **New appointment** |
| 2 | **Table** | Every appointment day in a searchable, sortable table with Excel and CSV export |
| 3 | **Summary** | The year's totals: audits, customer visits by site and month, and findings by site |
| 4 | **Manage** | **User & Role**, **Options** and **Holidays**. Only **Admin** accounts see it |
| 5 | **History** | Who changed what, and when |
| 6 | **📖 Documentation** | Opens this guide |
| 7 | **☀️ / 🌙** | Switches between light and dark mode |
| 8 | **Your name** | Opens the account menu |

Select your name to open the account menu:

![The account menu with Your profile and Sign out marked.](../images/steps/en/header-account-menu.webp)

1. **Your profile** shows your details and role.
2. **Sign out** ends your session. Use it when you finish.

> [!WARNING]
> On a shared computer, choose **Sign out** when you finish. Signing out ends your session, but the browser keeps its copy of the calendar (appointments, customer names, notes). Do not use shared or public computers for sensitive audit records.

### 1.4 How filtering works

1. Several values in one filter show records that match **any** of them. Ticking `UTL1` and `UTL2` in **Site** shows cards at UTL1 or UTL2.

   ![The Site filter with UTL1 and UTL2 ticked.](../images/steps/en/filter-1-or.webp)

2. Two or more filters together show only records that match **all** of them. **Audit Type** = Customer Audit and **Site** = UTL1 shows only Customer Audits at UTL1.

   ![Two sidebar filters in use at once.](../images/steps/en/filter-2-and.webp)

3. On **Schedule**, **Clear all** removes every filter.

   ![The Clear all button in the Schedule sidebar.](../images/steps/en/filter-3-clear.webp)

> [!NOTE]
> In **Table**, **Manage → User & Role** and **History**, each filter list has **Select All | Clear**, and the **`×`** on a filter button clears that filter at once.

### 1.5 How the system works

- Shared records are stored in **Cloudflare D1** behind a Cloudflare Worker, with a local browser cache (`calendar_qa_snapshot`) for fast display.
- Changes update the screen immediately (**Optimistic UI**) and save to the server in the background; if a save fails (expired session or dropped connection), a red alert banner appears at the top.

## 2. How the calendar works

### 2.1 Sites

The calendar covers 3 main sites (with sub-sites `UTL2A`, `UTL2B` under `UTL2`, and `UTL3A`, `UTL3T` under `UTL3`). Each has a color used for the strip on the left edge of its cards. The current colors are under **Site Color Code** in the Schedule sidebar. Administrators can change a color, and add or remove sites, in **Manage → Options → Site** (the color square beside each site). A `Shutdown Plant` rule can lock only the site codes below.

| Site | Default color |
|---|---|
| `UTL1` | `#c0392b` |
| `UTL2` | `#2e7d32` |
| `UTL2A` | `#66bb6a` |
| `UTL2B` | `#1b5e20` |
| `UTL3` | `#1e5fa8` |
| `UTL3A` | `#4a90d9` |
| `UTL3T` | `#123f73` |

### 2.2 Appointment status

A card's background color shows its status. The app works the status out for you; you never set it by hand. The numbers in the picture match the table.

![Schedule month view with one card of each status color numbered 1 to 5, and the Status Color legend numbered 6.](../images/steps/en/status-overview.webp)

| No. | Color | Status | Meaning | What to do |
|---|---|---|---|---|
| 1 | 🔴 Red | Incomplete Data | A required field or the date range is missing | Find it under **Incomplete Appointments** in the Schedule sidebar; each entry shows "Missing: …". Click it to open the form. |
| 2 | 🔵 Blue | Updated Data | Complete, no result yet, and edited in the last **3 days** | Check that the change is correct |
| 3 | 🟣 Purple | New Data | Complete, and created in the last 7 days | Nothing; it is a new booking |
| 4 | 🟡 Amber | Pending Result | Results have not been recorded yet. From the audit date on, the card stays amber until results are saved. An upcoming appointment is amber too once it is no longer new or recently edited. | Record the results after the audit |
| 5 | 🟢 Green | Complete Data | Results have been recorded. A card turns green only after **Save Results**. | Nothing |
| 6 | | **Status Color** legend | The same five colors, in the Schedule sidebar | |

The app checks completeness first (red), then recorded results (green), then pending results on or after the audit date (amber), then edits within **3 days** (blue), then creation within **7 days** (purple), and otherwise amber. The **Pending Result** list in the sidebar shows only appointments whose audit date has arrived.

![Schedule year view showing all 12 months with appointment and holiday markers.](../images/schedule-year.png "Schedule, year view (demonstration data)")

### 2.3 Day rules

Day cells show whether a date accepts audits. Always read the label on the cell. The numbers in the picture match the table.

![Schedule month view with a normal day, a public holiday, a No Customer Audits day and a Shutdown Plant day numbered 1 to 4.](../images/steps/en/dayrules-overview.webp)

| No. | Day cell | Rule | Customer Audit (CA) | Internal Audit (IA) |
|---|---|---|---|---|
| 1 | White | Normal working day | Allowed | Allowed |
| 2 | Gray | `Public Holiday` | Not booked; skipped inside a date range | Not booked; skipped inside a date range |
| 3 | Blue | `No Customer Audits` | Blocked: a CA range that includes this day cannot be saved | Allowed |
| 4 | Blue | `Shutdown Plant` | Allowed | Allowed only at sites the rule does not lock |

- Weekends and public holidays inside a date range are skipped and the other days are booked. If every day in the range is skipped, the app refuses to save. Weekend and holiday cells cannot be clicked, unless an appointment is already on them.
- When a range includes a `No Customer Audits` day, the form switches to **Internal Audit**. Sites locked by `Shutdown Plant` are removed from an IA's **Site**.
- These rules apply only to days an appointment does not already hold. If a day becomes a holiday or a restricted day after an appointment was booked on it, the appointment can still be opened, edited and moved away. It cannot be moved onto another restricted day.
- Holiday rules never move or delete existing appointments.

### 2.4 Required fields

| Audit type | Required fields |
|---|---|
| Customer Audit (CA) | Standard, Site, Customer, End Customer, Purpose, Target Package, Customer Name, QMS Host, and a valid date range |
| Internal Audit (IA) | Standard, Site, Audit Category, Area, QMS Host, and a valid date range |

1. **Create appointment** stays disabled until at least one main field has a value: for CA, one of Customer, Standard, Site, Customer Name, Purpose or QMS Host; for IA, one of Audit Category, Area, Standard, Site or QMS Host.

   ![The New appointment form with the disabled Create appointment button marked.](../images/steps/en/required-1-disabled.webp)

2. You can save before every field is filled. An incomplete appointment stays red and is listed under **Incomplete Appointments** with what is missing. Click it to complete it.

   ![The Incomplete Appointments list with an entry marked.](../images/steps/en/required-2-incomplete.webp)

> [!NOTE]
> An empty **From** date means the current date.

## 3. User: plan audits

### 3.1 Create a Customer Audit (CA)

1. Open **Schedule** in **Month** view and use the arrows to reach the month you are planning.

   ![Schedule with the page tab, the Month view and the month arrows marked.](../images/steps/en/ca-1-month.webp)

2. Check the day cells. A `No Customer Audits` day anywhere in the range blocks a CA; weekends and public holidays are skipped.

   ![A No Customer Audits day and a weekend marked on the calendar.](../images/steps/en/ca-2-days.webp)

3. Select **New appointment**. Or click a date to open that day's list, then select **+ New Appointment**. **Customer Audit** is already selected, unless the date is a `No Customer Audits` day.

   ![The New appointment button marked.](../images/steps/en/ca-3-new.webp)

4. Fill the eight CA fields and set **From** and **To**, or pick the days in **Date Selection**. The end date cannot be before the start date. How each kind of field works is explained under **Filling the fields** below.

   ![The New appointment form with the eight Customer Audit fields and the dates marked.](../images/steps/en/ca-4-fields.webp)

5. Select **Create appointment**.

   ![The Create appointment button marked.](../images/steps/en/ca-5-create.webp)

6. Check that the card appears on the right days and site. If it is red, complete it from **Incomplete Appointments**.

   ![The new cards on the calendar marked.](../images/steps/en/ca-6-card.webp)

**Filling the fields**

1. **Customer** and **End Customer** take one value. Type the first letters to filter the list (capitals do not matter), or type a new name.

   ![The Customer field with a filtered list.](../images/steps/en/field-1-single.webp)

2. **Standard**, **Site**, **Purpose**, **Target Package**, **Customer Name** and **QMS Host** (and **Area** for IA) take several values. Tick each one you need.

   ![A multi-value list with ticked values.](../images/steps/en/field-2-multi.webp)

3. For a value that is not in the list, type it and select **＋ Add "…"**.

   ![The Add option for a new value marked.](../images/steps/en/field-3-add.webp)

4. The **×** on a selected tag removes that value from this appointment only.

   ![The × on a selected tag marked.](../images/steps/en/field-4-tag.webp)

5. The **✕** beside a value in the open list deletes that value from the shared option list, for everyone.

   ![The ✕ beside a value in the open list marked.](../images/steps/en/field-5-delete.webp)

### 3.2 Create an Internal Audit (IA)

1. Pick a normal day, a `No Customer Audits` day, or a `Shutdown Plant` day whose rule does not lock your site.

   ![A No Customer Audits day marked on the calendar.](../images/steps/en/ia-1-day.webp)

2. Select **New appointment**, or click the date and select **+ New Appointment**, then choose **Internal Audit**.

   ![The Internal Audit choice in the form marked.](../images/steps/en/ia-2-type.webp)

3. Fill the five IA fields and the date range. **Area** takes several values; they are shown joined with ` / `.

   ![The five Internal Audit fields and the dates marked.](../images/steps/en/ia-3-fields.webp)

4. Select **Create appointment** and check the card.

   ![The new Internal Audit cards marked.](../images/steps/en/ia-4-card.webp)

### 3.3 Find, edit, or delete an appointment

1. Narrow the calendar with the sidebar filters: **Audit Type**, **QMS Host**, **Standard**, **Site**, **Customer**, **Purpose**, **Target Package**, **Customer Name** and **Audit Category**. **Clear all** removes them. Filters change only what you see.

   ![The sidebar filters and Clear all marked.](../images/steps/en/find-1-filters.webp)

2. Click a day or a card to open the day's list. Each card has **Audit Results** (clipboard), the eye to show its details, ✏️ to edit, and ✕ to delete.

   ![The day list with the four card buttons marked.](../images/steps/en/find-2-day.webp)

3. For a multi-day appointment, choose **Edit this day only** or **Edit entire appointment**. Deleting asks the same: **Delete this day only** or **Delete entire appointment**. When you edit one day, **From** and **To** are locked.

   ![The Edit Multi-Day Appointment choice with both options marked.](../images/steps/en/find-3-scope.webp)

4. Make the change, select **Save changes**, then check the day, site, and status.

   ![The Save changes button marked.](../images/steps/en/find-4-save.webp)

> [!NOTE]
> In **Table**, each row is one day. ✕ on a day of a multi-day appointment offers **This day** (delete only that day) or **All N days** (delete the whole appointment); a one-day appointment shows **Delete**.

## 4. QMS Host: review and record results

### 4.1 Review your audits

1. Open **Schedule** and tick your name under **QMS Host** (and your **Site**).

   ![The QMS Host filter open with names to tick.](../images/steps/en/review-1-filter.webp)

2. Open the day, select the eye on the card, and check the date, site, audit type, Standard, and Customer (CA) or Area (IA).

   ![A card's details shown in the day list.](../images/steps/en/review-2-details.webp)

> [!NOTE]
> If something is wrong, tell the User who planned it rather than changing it without approval. Before an IA on a `Shutdown Plant` day, confirm your site is not locked.

### 4.2 Record results

1. In the day's list, select **Audit Results** (clipboard) on the card.

   ![The Audit Results button on a card marked.](../images/steps/en/results-1-open.webp)

2. Enter **Major**, **Minor**, **OFI**, **OBS** and **Finding(s)** for each site. The rows cover every site in the series (one **General** row if there is no site).

   ![The Audit Results counts for a site marked.](../images/steps/en/results-2-enter.webp)

3. Check the numbers and the site, then select **Save Results**. Results apply to the whole multi-day series. A result with every count at 0 is saved too.

   ![The Save Results button marked.](../images/steps/en/results-3-save.webp)

4. For handover remarks, show the card's details and use **NOTES**. A note belongs to that day only and does not record who wrote it or when (every note shows "You" and "just now"), so put your name and the date in the text.

   ![The NOTES area of a card marked.](../images/steps/en/results-4-notes.webp)

5. The card turns **green** (`Complete Data`).

   ![The green cards after saving results marked.](../images/steps/en/results-5-green.webp)

> [!IMPORTANT]
> **Clear Results** removes the result, and the card goes back to amber. Results saved as all zeros with an older version of the app still count as "no result": open **Audit Results** and select **Save Results** again.

> [!TIP]
> If results disappear after a refresh, read any warning message and tell the User or the administrator before entering them again. Repeating the entry can create duplicates.

## 5. QA Admin: maintain users, options, and holidays

### 5.1 Users and QMS Hosts

1. Open **Manage**, then **User & Role**. Only **Admin** accounts see **Manage**.

   ![The Manage tab and the User & Role tab marked.](../images/steps/en/users-1-open.webp)

2. The cards at the top count the **QMS Hosts** by **Department** (`QA` / `Non-QA`, plus `Unassigned` if any) and the **accounts** by **Role** (`Admin` / `User`).

   ![The two summary cards marked.](../images/steps/en/users-2-cards.webp)

3. Filter the list with **All Sites**, **All Departments** and **All Roles**. The list is sorted by name.

   ![The three filters marked.](../images/steps/en/users-3-filters.webp)

4. To add someone, select **+ New User**; it creates the login and the QMS Host together. To change someone, select ✏️ on their row. A row with a login shows `ID: <User ID> · <Site>` under the name. A QMS Host without a login shows **`+`**, which opens **Create new user** with the name filled in.

   ![A user row with + New User, edit, the ID line and the + button marked.](../images/steps/en/users-4-row.webp)

5. In **Edit User & Role**, change **Display Name**, **Site**, **Department** or **Role**. To reset a forgotten password, type a new one of at least 8 characters in **New Password (Reset)**; leave it blank to keep the current one. A reset also unlocks an account that was locked after 5 wrong passwords. Select **Save Changes**. Renaming a host also renames them on their existing appointments.

   ![The Edit User & Role dialog with its fields and Save Changes marked.](../images/steps/en/users-5-edit.webp)

6. To remove someone, select ✕ on the row, then **Confirm**. Reassign their appointments first: the app refuses to remove a host who is on any appointment, past or future.

   ![The Confirm and Cancel buttons on a row marked.](../images/steps/en/users-6-delete.webp)

### 5.2 Form options

1. Open **Manage → Options**. Every group is listed: **Site** (with its color square), **Standard** (Internal Audit and Customer Audit), **Customer**, **End Customer**, **Purpose**, **Target Package**, **Customer Name** and **Audit Category**. Select a site's color square to change its color.

   ![The Options tab and a site color square marked.](../images/steps/en/options-1-groups.webp)

2. Type the new value in the group's box, then select **+ Add** (or press Enter). Check the spelling and look for duplicates first.

   ![A new value typed in the Customer group with + Add marked.](../images/steps/en/options-2-add.webp)

3. Drag a value to reorder it, or select its **✕** to remove it. The app refuses to remove a value while any appointment uses it (every group except Audit Category). Deleting the last appointment that uses a Customer, End Customer, Purpose or Audit Category also removes that value.

   ![A value in the Customer group marked.](../images/steps/en/options-3-chip.webp)

### 5.3 Holidays and restrictions

1. Open **Manage → Holidays**. Change the year with the arrows, or type a four-digit year and press Enter.

   ![The year arrows and year box marked, with a date in the year calendar.](../images/steps/en/holidays-1-open.webp)

2. Click a date in the year calendar, or select **Add Date Range Rule**.

   ![The Add Date Range Rule button marked.](../images/steps/en/holidays-2-range.webp)

3. In **Configure Calendar Status**, choose **Public / General Holiday**, **Shutdown Plant**, or **No Customer Audits**. New rules start as No Customer Audits, so check the choice.

   ![The three rule choices marked.](../images/steps/en/holidays-3-type.webp)

4. For `Shutdown Plant`, tick the sites to lock under **Affected Sites (Shutdown)**, or use **Select All**. **Save Status** stays disabled until at least one site is ticked.

   ![The Affected Sites (Shutdown) list marked.](../images/steps/en/holidays-4-sites.webp)

5. Fill **Holiday name / note** (optional), check the dates, rule and sites, then select **Save Status**.

   ![The dates, the name box and Save Status marked.](../images/steps/en/holidays-5-save.webp)

6. The **Public Holidays** card lists the year's holidays in date order. Select a holiday to rename it or move its date.

   ![The Public Holidays card and a holiday in the list marked.](../images/steps/en/holidays-6-list.webp)

7. To clear a rule, click its date in the year calendar.

   ![A date with a rule marked in the year calendar.](../images/steps/en/holidays-7-date.webp)

8. Select **Reset to Normal Day**. On a built-in public holiday, this turns the date into a working day (`Working Day`).

   ![The Reset to Normal Day button marked.](../images/steps/en/holidays-8-reset.webp)

> [!NOTE]
> Rules show on the Schedule calendar and in the form's date picker at once. They never move or delete existing appointments (see 2.3 Day rules). There is no Excel or CSV holiday import.

## 6. Reports: search, export, and history

### 6.1 Table and export

1. Open **Table**. Search by text, or use the filters (**All Audits / Customer Audit / Internal Audit**, **All Confirm**, **All Sites**, **All Standards**, **All Audit Categories**, **All Target Packages**, **All Customers**, **All QMS Hosts**) and the **From / To** dates.

   ![The Table search box, filters and dates marked.](../images/steps/en/table-1-filters.webp)

2. Click a column heading to sort; click again to reverse. **Reset filters** clears everything.

   ![A column heading and Reset filters marked.](../images/steps/en/table-2-sort.webp)

3. Check the count in the header ("N audits · M scheduled days"), then select **Export Excel** or **Export CSV**. The file holds every filtered row in the current sort order, across all pages, one row per scheduled day, with the same columns as the table on screen. The columns follow the **Audit Type** filter. Results and notes are not included.

   ![The count and the two export buttons marked.](../images/steps/en/table-3-export.webp)

> [!TIP]
> Before you share a file, open it and check the headers, the row count, and a sample site.

### 6.2 Summary

1. Open **Summary** and choose the year with the arrows or the year box.

   ![The year control marked.](../images/steps/en/summary-1-year.webp)

2. **Audit Visits by Site → Export to Excel** downloads `audit-visits-YEAR.xlsx` (Customer Audit site-days only).

   ![The Audit Visits Export to Excel button marked.](../images/steps/en/summary-2-visits.webp)

3. **Audit Findings by Site → Export to Excel** offers **Export All Sites (Full Matrix)**, **Export Summary Only**, or one site.

   ![The Audit Findings export menu marked.](../images/steps/en/summary-3-findings.webp)

### 6.3 History

1. Open **History**. Filter by text, **All Actions**, **All Entities**, and date range. Times are shown in your local time.

   ![The History search, filters and dates marked.](../images/steps/en/history-1-filters.webp)

2. **All Entities** has four groups: **Schedule** (`Appointment`), **Table** (`Audit Results`), **Summary** (`Findings Summary`), and **Manage** (`Holiday / Restriction`, `QMS Host`, `Customer`, `End Customer`, `Site`, `Standard`, `Purpose`, `Target Package`, `Customer Name`, `Audit Category`). **›** opens a group.

   ![The All Entities list with its four groups marked.](../images/steps/en/history-2-entities.webp)

3. Each row shows who made the change and when. The server records the account that was signed in.

   ![A History row with the user and the time marked.](../images/steps/en/history-3-row.webp)

4. **Admins:** select **Download change log** to save the server's own record of every change as a CSV file that opens in Excel. Each row has the time (UTC), the user, what was changed, and the record as it was before the change. Passwords are never included.

   ![The Download change log button marked.](../images/steps/en/history-4-changelog.webp)

> [!NOTE]
> History first loads the latest 200 changes; select **Load older changes** at the bottom for earlier ones (the filters search the changes loaded). Changes to the QMS Host list order are not recorded. If something looks wrong, note the time and record and contact the QA Admin.

> [!NOTE]
> An entry marked **This browser only** is stored only on this computer: it was recorded before History moved to the server, or it could not be saved there (a warning appears when that happens). Colleagues do not see it, and clearing browser data erases it.

> [!WARNING]
> Exported workbooks and the change log can contain customer names and audit details. Store and share them under UTAC's data-handling rules.

## 7. End-of-day checklist

- **User:** no red cards left; new and updated bookings have the right dates and hosts.
- **QMS Host:** results recorded for finished audits; pending ones have an owner and follow-up date.
- **QA Admin:** master-data and holiday requests checked against the right sites and dates.
- **Report user:** filters and period confirmed before sharing any export.
- **Everyone:** sign out on shared computers.

## 8. Troubleshooting

| Problem | What to check |
|---|---|
| An appointment is missing | Month or year, view (Week / Month / Year), and active filters; try **Clear all**. Month view shows at most 3 cards per day plus "+N more". |
| A card is red | **Incomplete Appointments** in the Schedule sidebar shows "Missing: …" for it. |
| Cannot book a CA | A `No Customer Audits` day somewhere in the range, or every day in the range is a weekend or public holiday. |
| Cannot book an IA | Every day is a weekend or public holiday, or a `Shutdown Plant` day in the range locks one of your sites. |
| Data looks out of date, or every change shows "A change could not be saved to the shared calendar" | The app cannot reach the server, so it shows this browser's copy. Check the network connection and reload the page. If your session has ended (the browser was closed, the 12-hour limit passed, or the password was changed), the app takes you back to the sign-in screen; sign in again. |
| A change disappeared after refresh | The screen updates immediately (optimistic UI) while saving to the server in the background. If the save failed (showing *"A change could not be saved..."*), reloading replaces the unsaved change with the server's copy. Make the change again once the warning is gone. |
| "Something went wrong on the server… give IT this reference" | Send the reference (8 letters and numbers) to IT with the time and what you did. IT finds the cause in the server log under that reference. |
| Export does not match | Filters, date range, year, and result count. |
| Sign-in screen appears every time | InPrivate/Incognito, or the browser clears site data on exit. |
| Cannot sign in | Check User ID and password. Ask your QA Admin to create your account in **Manage → User & Role** or reset a forgotten password. |
| "Too many failed sign-in attempts" | 5 wrong passwords in a row locked the account for 15 minutes. Wait, or ask your QA Admin to set a new password, which also unlocks it. |

When you report a problem, include the page, the time, the site, and what you did. Remove customer details from screenshots.
