import axios, { AxiosResponse } from 'axios';
import { ENV } from '../config/env';

export class AdasProxyService {
  private static baseUrl = ENV.ADAS_SERVICE_URL;

  /**
   * Performs an HTTP request with exponential backoff retries.
   */
  private static async requestWithRetry<T>(
    fn: () => Promise<AxiosResponse<T>>,
    maxRetries = 2,
    baseDelayMs = 200
  ): Promise<T> {
    let attempt = 0;
    while (attempt <= maxRetries) {
      try {
        const response = await fn();
        return response.data;
      } catch (err: any) {
        attempt++;
        if (attempt > maxRetries) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * Math.pow(2, attempt - 1)));
      }
    }
    throw new Error('Max retries exceeded');
  }

  public static async getStatus() {
    try {
      return await this.requestWithRetry(() =>
        axios.get(`${this.baseUrl}/status`, { timeout: 1500 })
      );
    } catch (error: any) {
      return {
        camera_active: false,
        current_stage: 0,
        stage_label: 'OFFLINE / DISCONNECTED',
        edge_worker_status: 'offline',
        ear: 0.0,
        fps: 0.0,
        face_detected: false,
        closure_duration: 0.0,
        drowsiness_injected: false,
        error: error.message || 'ADAS edge engine is not reachable on port 5050'
      };
    }
  }

  public static async toggleCamera(enabled?: boolean) {
    return this.requestWithRetry(() =>
      axios.post(`${this.baseUrl}/toggle_camera`, enabled === undefined ? {} : { enabled }, { timeout: 2500 })
    );
  }

  public static async injectDrowsiness(durationSeconds = 4.0) {
    return this.requestWithRetry(() =>
      axios.post(`${this.baseUrl}/inject_drowsiness`, { duration: durationSeconds }, { timeout: 2500 })
    );
  }

  public static async resetDrowsiness() {
    return this.requestWithRetry(() => axios.post(`${this.baseUrl}/reset_drowsiness`, {}, { timeout: 2500 }));
  }

  public static async updateConfig(config: { ear_threshold: number; closure_warning_sec: number }) {
    return this.requestWithRetry(() => axios.post(`${this.baseUrl}/config`, config, { timeout: 2500 }));
  }
}
