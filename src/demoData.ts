import type { Assignment, Engineer, Order, ActivityLog, State } from './types';
import { normalizeAssignment } from './types';

export function isDemoDevMode(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('demo') === '1';
}

function fmtISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildDemoSeed(weekOffset: number): {
  engineers: Engineer[];
  orders: Order[];
  assignments: Assignment[];
  activityLogs: ActivityLog[];
  customerOptions: string[];
  endCustomerOptions: string[];
  targetPackageOptions: string[];
  customerNameOptions: string[];
  auditCategoryOptions: string[];
} {
  // Compute Monday of the current weekOffset (epoch: 2026-06-29)
  const monday = new Date(2026, 5, 29);
  monday.setDate(monday.getDate() + weekOffset * 7);
  const dateForDay = (wd: number) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + wd);
    return fmtISO(d);
  };

  const engineers: Engineer[] = [
    {
      id: 'eng_demo_1',
      name: 'Jitra S.',
      role: 'Lead QMS Auditor',
      site: 'UTL1',
      department: 'QA',
      subDepartments: ['QMS', 'QS Audit'],
    },
    {
      id: 'eng_demo_2',
      name: 'Somchai K.',
      role: 'EHS & ESD Auditor',
      site: 'UTL2',
      department: 'QA',
      subDepartments: ['EHS', 'ESD'],
    },
    {
      id: 'eng_demo_3',
      name: 'Nattapong P.',
      role: 'QA Specialist',
      site: 'UTL3',
      department: 'QA',
      subDepartments: ['QS Audit', 'QMS'],
    },
    {
      id: 'eng_demo_4',
      name: 'Wipa R.',
      role: 'Process Engineer',
      site: 'UTL1',
      department: 'Non-QA',
      subDepartments: [],
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord_demo_1',
      code: 'CS-INFINEON',
      customer: 'Infineon',
      product: 'QFN',
      plant: 'QMS',
      purpose: 'annual audit',
    },
    {
      id: 'ord_demo_2',
      code: 'CS-NXP',
      customer: 'NXP',
      product: 'BGA',
      plant: 'ESD',
      purpose: 'product qualification',
    },
    {
      id: 'ord_demo_3',
      code: 'IA-QMS',
      customer: 'Internal Audit',
      product: '',
      plant: 'QMS',
      purpose: 'QMS audit',
    },
    {
      id: 'ord_demo_4',
      code: 'IA-EHS',
      customer: 'Internal Audit',
      product: '',
      plant: 'EHS',
      purpose: 'annual audit',
    },
  ];

  const assignments: Assignment[] = [
    normalizeAssignment({
      id: 'asg_demo_1',
      order: 'ord_demo_1',
      eng: 'eng_demo_1',
      week: weekOffset,
      day: 0,
      date: dateForDay(0),
      sectionType: 'customer',
      auditType: 'CS',
      customer: 'Infineon',
      endCustomer: 'Bosch',
      purpose: 'annual audit',
      standard: 'IATF16949/ISO9001',
      department1: 'IATF16949/ISO9001',
      site: 'UTL1',
      site1: 'UTL1',
      targetPackage: 'QFN',
      customerNames: 'Hans M.',
      qmsHost: 'Jitra S.',
      auditor1: 'Jitra S.',
      createdBy: 'Demo Admin',
      results: {
        UTL1: { major: 0, minor: 2, ofi: 1, obs: 0, findings: 3, recorded: true },
      },
    }),
    normalizeAssignment({
      id: 'asg_demo_2',
      order: 'ord_demo_2',
      eng: 'eng_demo_2',
      week: weekOffset,
      day: 1,
      date: dateForDay(1),
      sectionType: 'customer',
      auditType: 'CS',
      customer: 'NXP',
      endCustomer: 'Continental',
      purpose: 'product qualification',
      standard: 'ESD Audit',
      department1: 'ESD Audit',
      site: 'UTL2',
      site1: 'UTL2',
      targetPackage: 'BGA',
      customerNames: 'Anna K.',
      qmsHost: 'Somchai K.',
      auditor1: 'Somchai K.',
      createdBy: 'Demo Admin',
    }),
    normalizeAssignment({
      id: 'asg_demo_3',
      order: 'ord_demo_3',
      eng: 'eng_demo_3',
      week: weekOffset,
      day: 2,
      date: dateForDay(2),
      sectionType: 'internal',
      auditType: 'IA',
      auditCategory: 'Process Audit',
      standard: 'QMS',
      department2: 'QMS',
      area: 'QMS',
      site: 'UTL3',
      site2: 'UTL3',
      qmsHost: 'Nattapong P.',
      auditor2: 'Nattapong P.',
      createdBy: 'Demo Admin',
      results: {
        UTL3: { major: 0, minor: 0, ofi: 0, obs: 0, findings: 0, recorded: true },
      },
    }),
    normalizeAssignment({
      id: 'asg_demo_4',
      order: 'ord_demo_4',
      eng: 'eng_demo_2',
      week: weekOffset,
      day: 4,
      date: dateForDay(4),
      sectionType: 'internal',
      auditType: 'IA',
      auditCategory: 'Safety & Environment',
      standard: 'EHS',
      department2: 'EHS',
      area: 'EHS',
      site: 'UTL1/UTL2',
      site2: 'UTL1/UTL2',
      qmsHost: 'Somchai K.',
      auditor2: 'Somchai K.',
      createdBy: 'Demo Admin',
    }),
  ];

  const nowIso = new Date().toISOString();
  const activityLogs: ActivityLog[] = [
    {
      id: 'log_demo_1',
      timestamp: nowIso,
      user: { name: 'Demo Admin', avatarInitials: 'DA' },
      actionType: 'CREATE',
      entityType: 'APPOINTMENT',
      description: 'Created appointment "CS-INFINEON" for [Customer] Infineon on [Site] UTL1',
    },
    {
      id: 'log_demo_2',
      timestamp: nowIso,
      user: { name: 'Demo Admin', avatarInitials: 'DA' },
      actionType: 'UPDATE',
      entityType: 'APPOINTMENT',
      description: 'Updated Audit Results for appointment "CS-INFINEON"',
    },
    {
      id: 'log_demo_3',
      timestamp: nowIso,
      user: { name: 'Demo Admin', avatarInitials: 'DA' },
      actionType: 'CREATE',
      entityType: 'QMS_HOST',
      description: 'Added QMS Host "Wipa R." (UTL1 · Non-QA)',
    },
  ];

  return {
    engineers,
    orders,
    assignments,
    activityLogs,
    customerOptions: ['Infineon', 'NXP', 'Texas Instruments'],
    endCustomerOptions: ['Bosch', 'Continental'],
    targetPackageOptions: ['QFN', 'BGA', 'SOP'],
    customerNameOptions: ['Hans M.', 'Anna K.'],
    auditCategoryOptions: ['Process Audit', 'Safety & Environment'],
  };
}

export function seedDemoLocalUsersIfNeeded(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem('calendar_qa_users');
    const existing = raw ? JSON.parse(raw) : [];
    if (Array.isArray(existing) && existing.length > 0) return;
    const demoUsers = [
      {
        id: 'usr_demo_admin',
        username: 'demo',
        name: 'Jitra S.',
        role: 'admin',
        site: 'UTL1',
        department: 'QA',
        engineerId: 'eng_demo_1',
        avatarInitials: 'JS',
      },
      {
        id: 'usr_demo_2',
        username: '100202',
        name: 'Somchai K.',
        role: 'user',
        site: 'UTL2',
        department: 'QA',
        engineerId: 'eng_demo_2',
        avatarInitials: 'SK',
      },
      {
        id: 'usr_demo_3',
        username: '100203',
        name: 'Nattapong P.',
        role: 'user',
        site: 'UTL3',
        department: 'QA',
        engineerId: 'eng_demo_3',
        avatarInitials: 'NP',
      },
    ];
    localStorage.setItem('calendar_qa_users', JSON.stringify(demoUsers));
  } catch {}
}

export function applyDemoModeToState(base: State, weekOffset: number): State {
  seedDemoLocalUsersIfNeeded();
  const hasExistingData = (base.assignments?.length || 0) > 0 || (base.engineers?.length || 0) > 0;
  const demoUser = {
    id: 'usr_demo_admin',
    username: 'demo',
    name: 'Demo Admin',
    role: 'admin',
    site: 'UTL1',
    department: 'QA',
    engineerId: 'eng_demo_1',
    avatarInitials: 'DA',
  };

  if (hasExistingData) {
    return {
      ...base,
      authed: true,
      page: 'schedule',
      currentUser: base.currentUser?.id ? base.currentUser : demoUser,
    };
  }

  const seed = buildDemoSeed(weekOffset);
  return {
    ...base,
    authed: true,
    page: 'schedule',
    currentUser: demoUser,
    engineers: seed.engineers,
    orders: seed.orders,
    assignments: seed.assignments,
    activityLogs: seed.activityLogs,
    customerOptions: seed.customerOptions,
    endCustomerOptions: seed.endCustomerOptions,
    targetPackageOptions: seed.targetPackageOptions,
    customerNameOptions: seed.customerNameOptions,
    auditCategoryOptions: seed.auditCategoryOptions,
  };
}
