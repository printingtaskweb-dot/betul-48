import { describe, it, expect } from 'vitest';
import {
  getStaffHomeRoute,
  isPlatformAdminProfile,
  isMunicipalExecutiveProfile,
  maskPhoneNumber,
  canVerifyCase,
} from '../roleDefinitions';
import {
  getTier,
  roleLabel,
  canViewComplaint,
  canAllotComplaint,
  canResolveComplaint,
  type Viewer,
} from '../hierarchy';
import { isActiveComplaintOverdue } from '../../pages/admin/municipal/hooks/useMunicipalMetrics';
import {
  lettersAndSpaces,
  mobileDigits,
  wholeNumber,
  decimalNumber,
  isValidMobile,
} from '../inputValidation';
import { escapeCsvCell, buildComplaintsCsv } from '../csvExport';
import { distanceMeters, findWardForPoint, type Ward } from '../wardTypes';

describe('roleDefinitions', () => {
  it('routes every role to its dedicated portal', () => {
    expect(getStaffHomeRoute({ role: 'admin', is_admin: true })).toBe('/admin/dashboard');
    expect(getStaffHomeRoute({ role: 'platform_owner' })).toBe('/admin/dashboard');
    expect(getStaffHomeRoute({ role: 'municipal_administrator' })).toBe('/municipal/dashboard');
    expect(getStaffHomeRoute({ role: 'deputy_commissioner' })).toBe('/municipal/dashboard');
    expect(getStaffHomeRoute({ role: 'control_room' })).toBe('/control-room');
    expect(getStaffHomeRoute({ role: 'verification_officer' })).toBe('/verifier');
    expect(getStaffHomeRoute({ role: 'department_head' })).toBe('/dept/dashboard');
    expect(getStaffHomeRoute({ role: 'supervisor' })).toBe('/dept/dashboard');
    expect(getStaffHomeRoute({ role: 'field_employee' })).toBe('/dept/dashboard');
    expect(getStaffHomeRoute({ role: 'management_viewer' })).toBe('/dept/dashboard');
    expect(getStaffHomeRoute({ role: 'citizen' })).toBe('/');
  });

  it('distinguishes platform admins from municipal executives', () => {
    expect(isPlatformAdminProfile({ is_admin: true, role: 'municipal_administrator' })).toBe(true);
    expect(isPlatformAdminProfile({ role: 'platform_owner' })).toBe(true);
    expect(isPlatformAdminProfile({ role: 'municipal_administrator' })).toBe(false);
    expect(isPlatformAdminProfile({ role: 'deputy_commissioner' })).toBe(false);
    expect(isMunicipalExecutiveProfile({ role: 'municipal_administrator' })).toBe(true);
    expect(isMunicipalExecutiveProfile({ role: 'deputy_commissioner' })).toBe(true);
    expect(isMunicipalExecutiveProfile({ role: 'supervisor' })).toBe(false);
  });

  it('masks citizen phone numbers and blocks conflict-of-interest verification', () => {
    expect(maskPhoneNumber('9876543210')).toBe('98******10');
    expect(maskPhoneNumber('')).toBe('—');
    expect(maskPhoneNumber('1234')).toBe('******');
    expect(canVerifyCase('ver-1', { assigned_to: 'staff-1', assigned_by: 'sup-1', supervisor_id: 'sup-1' })).toBe(true);
    expect(canVerifyCase('ver-1', { assigned_to: 'ver-1' })).toBe(false);
    expect(canVerifyCase('ver-1', { supervisor_id: 'ver-1' })).toBe(false);
    expect(canVerifyCase('', { assigned_to: 'staff-1' })).toBe(false);
  });
});

describe('hierarchy & access control', () => {
  it('assigns exact numeric tiers to roles', () => {
    expect(getTier('platform_owner')).toBe(-1);
    expect(getTier('municipal_administrator')).toBe(0);
    expect(getTier('deputy_commissioner')).toBe(1);
    expect(getTier('verification_officer')).toBe(1);
    expect(getTier('department_head')).toBe(2);
    expect(getTier('area_officer')).toBe(3);
    expect(getTier('control_room')).toBe(3);
    expect(getTier('supervisor')).toBe(4);
    expect(getTier('field_employee')).toBe(5);
    expect(getTier('dept_staff')).toBe(5);
    expect(getTier('management_viewer')).toBe(6);
  });

  it('enforces department isolation, allotment permissions, and field resolution rules', () => {
    const deputy: Viewer = { id: 'u1', role: 'deputy_commissioner', linked_department_id: null };
    const headWater: Viewer = { id: 'u2', role: 'department_head', linked_department_id: 'dept-water' };
    const workerWater: Viewer = { id: 'u3', role: 'field_employee', linked_department_id: 'dept-water' };
    const viewer: Viewer = { id: 'u4', role: 'management_viewer', linked_department_id: 'dept-water' };

    const waterOwned = { department_id: 'dept-water', assigned_to: 'u3' };
    const waterOther = { department_id: 'dept-water', assigned_to: 'someone-else' };
    const roadComplaint = { department_id: 'dept-road', assigned_to: null };

    expect(canViewComplaint(deputy, roadComplaint)).toBe(true);
    expect(canViewComplaint(headWater, waterOther)).toBe(true);
    expect(canViewComplaint(headWater, roadComplaint)).toBe(false);
    expect(canViewComplaint(workerWater, waterOwned)).toBe(true);
    expect(canViewComplaint(workerWater, waterOther)).toBe(false);

    expect(canAllotComplaint(deputy, 'dept-road')).toBe(true);
    expect(canAllotComplaint(headWater, 'dept-water')).toBe(true);
    expect(canAllotComplaint(headWater, 'dept-road')).toBe(false);
    expect(canAllotComplaint(workerWater, 'dept-water')).toBe(false);
    expect(canAllotComplaint(viewer, 'dept-water')).toBe(false);

    expect(canResolveComplaint(workerWater, waterOwned)).toBe(true);
    expect(canResolveComplaint(workerWater, waterOther)).toBe(false);
    expect(canResolveComplaint(viewer, waterOwned)).toBe(false);
  });
});

describe('inputValidation', () => {
  it('sanitizes names, Indian mobile numbers, integers, and decimals', () => {
    expect(lettersAndSpaces('Ramesh 123! Kumar')).toBe('Ramesh  Kumar');
    expect(mobileDigits('+91 98765-43210')).toBe('9876543210');
    expect(mobileDigits('09876543210')).toBe('9876543210');
    expect(isValidMobile('')).toBe(true);
    expect(isValidMobile('9876543210')).toBe(true);
    expect(isValidMobile('1234567890')).toBe(false);
    expect(wholeNumber('a1b2c3d4', 3)).toBe('123');
    expect(decimalNumber('-21.90.5abc')).toBe('-21.905');
  });
});

describe('csvExport', () => {
  it('escapes commas, quotes, newlines, and neutralizes spreadsheet formula injection', () => {
    expect(escapeCsvCell('Ward 4')).toBe('Ward 4');
    expect(escapeCsvCell('Kothi Bazaar, Betul')).toBe('"Kothi Bazaar, Betul"');
    expect(escapeCsvCell('Note with "quotes"')).toBe('"Note with ""quotes"""');
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+123')).toBe("'+123");
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('builds CSV rows and masks phones when requested', () => {
    const csv = buildComplaintsCsv(
      [
        {
          ticket_number: 'BTL-1001',
          status: 'pending',
          description: '=1+1',
          citizen_name: 'Asha',
          citizen_phone: '9876543210',
          department: { name: 'Water' },
          ward: { ward_number: 5, name: 'Ganj' },
        },
      ],
      { maskPhones: true },
    );
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Ticket Number,Status,Department');
    expect(lines[1]).toContain('BTL-1001,pending,Water,Ward 5 · Ganj,Asha,98******10');
    expect(lines[1]).toContain("'=1+1");
  });
});

describe('wardTypes geospatial helpers', () => {
  it('calculates haversine distance and prioritizes polygon boundaries over radius circles', () => {
    expect(distanceMeters(21.9, 77.9, 21.9, 77.9)).toBe(0);
    expect(distanceMeters(21.9, 77.9, 21.909, 77.9)).toBeGreaterThan(950);

    const wards: Ward[] = [
      {
        id: 'w-inactive',
        ward_number: 1,
        name: 'Inactive',
        name_hindi: null,
        description: null,
        center_latitude: 21.9001,
        center_longitude: 77.9001,
        radius_meters: 2000,
        pincode: null,
        is_active: false,
        created_at: '',
        updated_at: '',
        created_by: null,
      },
      {
        id: 'w-radius',
        ward_number: 2,
        name: 'Radius Ward',
        name_hindi: null,
        description: null,
        center_latitude: 21.905,
        center_longitude: 77.905,
        radius_meters: 3000,
        pincode: null,
        is_active: true,
        created_at: '',
        updated_at: '',
        created_by: null,
      },
      {
        id: 'w-poly',
        ward_number: 3,
        name: 'Polygon Ward',
        name_hindi: null,
        description: null,
        center_latitude: null,
        center_longitude: null,
        radius_meters: 500,
        pincode: null,
        boundary_coordinates: [
          [21.90, 77.90],
          [21.91, 77.90],
          [21.91, 77.91],
          [21.90, 77.91],
        ],
        is_active: true,
        created_at: '',
        updated_at: '',
        created_by: null,
      },
    ];

    expect(findWardForPoint(21.905, 77.905, wards)?.id).toBe('w-poly');
    expect(findWardForPoint(21.915, 77.915, wards)?.id).toBe('w-radius');
  });
});

describe('SLA pause-aware overdue checks & Hindi role labels', () => {
  it('excludes paused or done complaints and honors explicit SLA deadlines', () => {
    const nowMs = Date.parse('2026-12-01T12:00:00Z');
    const expiredIso = '2026-11-30T12:00:00Z';
    const futureIso = '2026-12-02T12:00:00Z';

    expect(isActiveComplaintOverdue({ status: 'pending', sla_paused: true, deadline_at: expiredIso, created_at: expiredIso }, nowMs)).toBe(false);
    expect(isActiveComplaintOverdue({ status: 'in_progress', sla_paused: false, deadline_at: expiredIso, created_at: expiredIso }, nowMs)).toBe(true);
    expect(isActiveComplaintOverdue({ status: 'in_progress', sla_paused: false, deadline_at: futureIso, created_at: expiredIso }, nowMs)).toBe(false);
    expect(isActiveComplaintOverdue({ status: 'in_progress', sla_paused: false, sla_breached: true, deadline_at: futureIso, created_at: futureIso }, nowMs)).toBe(true);
    expect(isActiveComplaintOverdue({ status: 'resolved', sla_paused: false, deadline_at: expiredIso, created_at: expiredIso }, nowMs)).toBe(false);
  });

  it('returns localized Hindi and English labels across roles', () => {
    expect(roleLabel('platform_owner', 'en')).toBe('Platform Owner');
    expect(roleLabel('platform_owner', 'hi')).toBe('प्लेटफ़ॉर्म स्वामी');
    expect(roleLabel('department_head', 'hi')).toBe('विभाग प्रमुख');
    expect(roleLabel('field_employee', 'hi')).toBe('परिचालन / मैदानी कर्मचारी');
  });
});
