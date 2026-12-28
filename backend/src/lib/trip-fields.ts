/** Every trip column except routeGeometry, which is far too large for a list. */
export const TRIP_FIELDS = {
  id: true, vehicleId: true, driverId: true, origin: true, destination: true, originLatitude: true, originLongitude: true, destinationLatitude: true, destinationLongitude: true,
  status: true, distance: true, estimatedDuration: true, startedAt: true, completedAt: true, createdAt: true, updatedAt: true
} as const;
