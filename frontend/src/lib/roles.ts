export const STAFF = ['ADMIN', 'FLEET_MANAGER'];
/** GUEST looks around without an account; MEMBER signed up. They see the fleet, and the server decides what they may change. */
export const VIEWERS = ['GUEST', 'MEMBER'];
export const FLEET = [...STAFF, 'MAINTENANCE_MANAGER'];
export const SEES_ROAD = [...STAFF, ...VIEWERS];
export const SEES_FLEET = [...FLEET, ...VIEWERS];
export const homeFor = (role?: string) => (role === 'DRIVER' ? '/cab' : role === 'MAINTENANCE_MANAGER' ? '/vehicles' : '/');
