-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'FLEET_MANAGER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "licenseNumber" TEXT,
    "safetyRating" DOUBLE PRECISION NOT NULL DEFAULT 95.0,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverBlinks" (
    "driverId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "mean" DOUBLE PRECISION NOT NULL,
    "m2" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriverBlinks_pkey" PRIMARY KEY ("driverId")
);

-- CreateTable
CREATE TABLE "FitnessCheck" (
    "id" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "medianMs" INTEGER NOT NULL,
    "usualMs" INTEGER,
    "lapses" INTEGER NOT NULL,
    "falseStarts" INTEGER NOT NULL,
    "shown" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FitnessCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "plateNumber" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL DEFAULT 'Volvo Trucks',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "healthScore" DOUBLE PRECISION NOT NULL DEFAULT 98.0,
    "fuelLevel" DOUBLE PRECISION NOT NULL DEFAULT 85.0,
    "driverId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trip" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "originLatitude" DOUBLE PRECISION NOT NULL DEFAULT 12.9716,
    "originLongitude" DOUBLE PRECISION NOT NULL DEFAULT 77.5946,
    "destinationLatitude" DOUBLE PRECISION NOT NULL DEFAULT 19.0760,
    "destinationLongitude" DOUBLE PRECISION NOT NULL DEFAULT 72.8777,
    "routeGeometry" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "distance" DOUBLE PRECISION NOT NULL DEFAULT 980.0,
    "estimatedDuration" DOUBLE PRECISION NOT NULL DEFAULT 18.5,
    "startedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleTelemetry" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "tripId" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "speed" DOUBLE PRECISION NOT NULL,
    "rpm" INTEGER NOT NULL,
    "engineTemp" DOUBLE PRECISION NOT NULL,
    "batteryVoltage" DOUBLE PRECISION NOT NULL DEFAULT 24.2,
    "fuelLevel" DOUBLE PRECISION NOT NULL DEFAULT 85.0,
    "heading" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "steerRate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "latAccel" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleTelemetry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverSafetyEvent" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "tripId" TEXT,
    "eventType" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "earValue" DOUBLE PRECISION,
    "stage" INTEGER NOT NULL DEFAULT 0,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "closureDuration" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "assigneeId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriverSafetyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskPrediction" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "tripId" TEXT,
    "riskScore" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "riskLevel" TEXT NOT NULL DEFAULT 'LOW',
    "fatigueFactor" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "speedFactor" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "maneuverFactor" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "recommendedAction" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskPrediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyState" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "tripId" TEXT,
    "cognitiveHeadroomIndex" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "rawStage" INTEGER NOT NULL DEFAULT 0,
    "modulatedStage" INTEGER NOT NULL DEFAULT 0,
    "isSuppressed" BOOLEAN NOT NULL DEFAULT false,
    "suppressionReason" TEXT,
    "lastUpdated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SafetyState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterventionEvent" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "tripId" TEXT,
    "interventionLevel" TEXT NOT NULL,
    "isModulated" BOOLEAN NOT NULL DEFAULT false,
    "headroomIndexAtTrigger" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "actionTaken" TEXT NOT NULL,
    "dispatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InterventionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecoveryEvent" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "tripId" TEXT,
    "startStage" INTEGER NOT NULL,
    "targetStage" INTEGER NOT NULL DEFAULT 0,
    "recoveryWindowSec" DOUBLE PRECISION NOT NULL DEFAULT 3.0,
    "observedAttentiveSec" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "isRecovered" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScenarioSimulation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "speed" DOUBLE PRECISION NOT NULL,
    "ear" DOUBLE PRECISION NOT NULL,
    "mar" DOUBLE PRECISION NOT NULL,
    "steerRate" DOUBLE PRECISION NOT NULL,
    "latAccel" DOUBLE PRECISION NOT NULL,
    "sessionHours" DOUBLE PRECISION NOT NULL,
    "predictedRisk" DOUBLE PRECISION NOT NULL,
    "predictedLevel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScenarioSimulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ForecastLog" (
    "id" TEXT NOT NULL,
    "tripId" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chI" DOUBLE PRECISION NOT NULL,
    "criticalThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.30,
    "slope" DOUBLE PRECISION,
    "predictedSecondsToCritical" DOUBLE PRECISION,
    "forecastConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "forecastActive" BOOLEAN NOT NULL DEFAULT false,
    "selectedTier" TEXT,
    "interventionAction" TEXT,
    "workloadState" TEXT,
    "interventionDelayed" BOOLEAN NOT NULL DEFAULT false,
    "delayReason" TEXT,
    "delayDurationMs" INTEGER,
    "driverResponse" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "macroMfi" DOUBLE PRECISION,
    "macroState" TEXT,
    "forecastTargetThreshold" DOUBLE PRECISION,
    "macroAdvisoryEmitted" BOOLEAN,

    CONSTRAINT "ForecastLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Geofence" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "polygon" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Geofence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Driver_userId_key" ON "Driver"("userId");

-- CreateIndex
CREATE INDEX "FitnessCheck_driverId_createdAt_idx" ON "FitnessCheck"("driverId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plateNumber_key" ON "Vehicle"("plateNumber");

-- CreateIndex
CREATE INDEX "VehicleTelemetry_vehicleId_timestamp_idx" ON "VehicleTelemetry"("vehicleId", "timestamp");

-- CreateIndex
CREATE INDEX "VehicleTelemetry_tripId_timestamp_idx" ON "VehicleTelemetry"("tripId", "timestamp");

-- CreateIndex
CREATE INDEX "DriverSafetyEvent_vehicleId_createdAt_idx" ON "DriverSafetyEvent"("vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "DriverSafetyEvent_driverId_createdAt_idx" ON "DriverSafetyEvent"("driverId", "createdAt");

-- CreateIndex
CREATE INDEX "RiskPrediction_vehicleId_createdAt_idx" ON "RiskPrediction"("vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "InterventionEvent_vehicleId_dispatchedAt_idx" ON "InterventionEvent"("vehicleId", "dispatchedAt");

-- CreateIndex
CREATE INDEX "RecoveryEvent_vehicleId_createdAt_idx" ON "RecoveryEvent"("vehicleId", "createdAt");

-- CreateIndex
CREATE INDEX "ForecastLog_vehicleId_timestamp_idx" ON "ForecastLog"("vehicleId", "timestamp");

-- CreateIndex
CREATE INDEX "ForecastLog_tripId_timestamp_idx" ON "ForecastLog"("tripId", "timestamp");

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverBlinks" ADD CONSTRAINT "DriverBlinks_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FitnessCheck" ADD CONSTRAINT "FitnessCheck_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleTelemetry" ADD CONSTRAINT "VehicleTelemetry_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleTelemetry" ADD CONSTRAINT "VehicleTelemetry_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSafetyEvent" ADD CONSTRAINT "DriverSafetyEvent_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSafetyEvent" ADD CONSTRAINT "DriverSafetyEvent_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSafetyEvent" ADD CONSTRAINT "DriverSafetyEvent_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverSafetyEvent" ADD CONSTRAINT "DriverSafetyEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskPrediction" ADD CONSTRAINT "RiskPrediction_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskPrediction" ADD CONSTRAINT "RiskPrediction_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RiskPrediction" ADD CONSTRAINT "RiskPrediction_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyState" ADD CONSTRAINT "SafetyState_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyState" ADD CONSTRAINT "SafetyState_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyState" ADD CONSTRAINT "SafetyState_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterventionEvent" ADD CONSTRAINT "InterventionEvent_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterventionEvent" ADD CONSTRAINT "InterventionEvent_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterventionEvent" ADD CONSTRAINT "InterventionEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryEvent" ADD CONSTRAINT "RecoveryEvent_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryEvent" ADD CONSTRAINT "RecoveryEvent_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryEvent" ADD CONSTRAINT "RecoveryEvent_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForecastLog" ADD CONSTRAINT "ForecastLog_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForecastLog" ADD CONSTRAINT "ForecastLog_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ForecastLog" ADD CONSTRAINT "ForecastLog_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE SET NULL ON UPDATE CASCADE;

