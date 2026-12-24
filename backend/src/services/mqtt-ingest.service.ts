import mqtt, { MqttClient } from 'mqtt';
import { ENV } from '../config/env';
import { ingestTelemetry } from './telemetry-ingest.service';

const TOPIC = 'fleet/+/telemetry';

/** Optional: set MQTT_URL to receive readings published to fleet/<plate or id>/telemetry. */
export class MqttIngestService {
  private static client: MqttClient | null = null;

  public static start() {
    if (!ENV.MQTT_URL || this.client) return;
    this.client = mqtt.connect(ENV.MQTT_URL, { username: ENV.MQTT_USERNAME, password: ENV.MQTT_PASSWORD });
    this.client.on('connect', () => {
      console.log(`[MQTT] Connected, listening on ${TOPIC}`);
      this.client?.subscribe(TOPIC);
    });
    this.client.on('error', (e) => console.warn(`[MQTT] ${e.message}`));
    this.client.on('message', async (topic, message) => {
      try {
        // The topic, which the broker can restrict per device, decides the vehicle.
        const result = await ingestTelemetry({ ...JSON.parse(message.toString()), vehicleId: topic.split('/')[1] });
        if (!result.ok) console.warn(`[MQTT] ${topic}: ${result.error}`);
      } catch (e: any) {
        console.warn(`[MQTT] ${topic}: ${e.message}`);
      }
    });
  }

  public static status() {
    if (!this.client) return 'off';
    return this.client.connected ? 'connected' : 'connecting';
  }
}
