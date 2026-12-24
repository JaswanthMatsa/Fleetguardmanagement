export const STAFF = ['ADMIN', 'FLEET_MANAGER'];
export const FLEET = [...STAFF, 'MAINTENANCE_MANAGER'];
export const homeFor = (role?: string) => (role === 'DRIVER' ? '/cab' : role === 'MAINTENANCE_MANAGER' ? '/vehicles' : '/');
