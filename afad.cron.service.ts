import { subDays, subMinutes } from "date-fns";

import { EarthquakeDto } from "../../dtos/turkey.dto.js";
import { inject, injectable } from "inversify";
import TYPES from "../../types.js";
import { IAfadRepository } from "../../database/repositories/contracts/afad.repository.interface.js";
import { IAfadCronService } from "../contracts/afad.cron.service.interface.js";
import { IAfadAlertService } from "../contracts/afad.alert.service.interface.js";
import { AfadMapper } from "./afad.mapper.js";

@injectable()
export class AfadCronService implements IAfadCronService {
  //* Afad repository enjekte edilir */
  constructor(
    @inject(TYPES.IAfadRepository) private afadRepository: IAfadRepository,
    @inject(TYPES.IAfadAlertService) private afadAlertService: IAfadAlertService
  ) {}

  //* Server ayağa kalktığında seed data kayıt edilir (ilk 30 günlük DB verisi) */
  async seedInitialEarthquakes(): Promise<void> {
    const earthquakes = await this.fetchEarthquakesFromApi(30);

    // Null veya boş alan içeren kayıtları filtrele
    const filteredEarthquakes = earthquakes.filter((quake) => {
      // lastUpdateDate hariç tüm alanların null/undefined olmaması gerekiyor
      return (
        quake.eventID != null &&
        quake.rms != null &&
        quake.latitude != null &&
        quake.longitude != null &&
        quake.depth != null &&
        quake.magnitude != null &&
        quake.location &&
        quake.type &&
        quake.country &&
        quake.province &&
        quake.district &&
        quake.neighborhood &&
        quake.date != null &&
        typeof quake.isEventUpdate === "boolean"
      );
    });

    if (filteredEarthquakes.length === 0) {
      console.warn("⚠️ Uygun deprem verisi bulunamadı, kayıt yapılmadı.");
      return;
    }

    await this.afadRepository.saveMany(
      AfadMapper.dtoToEntities(filteredEarthquakes)
    );

    console.log(`✅ ${filteredEarthquakes.length} deprem kaydedildi.`);
  }

  //* Her 10 dakikada bir çalışan cron job için */
  async fetchLatestEarthquakes(): Promise<void> {
    const earthquakes = await this.fetchEarthquakesFromApi(0); // ~10 dakika
    if (!earthquakes.length) return;

    const lastId = await this.afadRepository.getLatestEventId();
    const newEarthquakes = earthquakes.filter(
      (e) => parseInt(e.eventID) > lastId
    );
    await this.afadAlertService.handleNewEarthquakes(newEarthquakes);
    if (!newEarthquakes.length) return;
    // DB'ye kaydet
    await this.afadRepository.saveMany(
      AfadMapper.dtoToEntities(newEarthquakes)
    );
  }

  //* ----------- Helper Methods ----------- **/

  //* AFAD API'den deprem verilerini çeker */
  private async fetchEarthquakesFromApi(
    days: number
  ): Promise<EarthquakeDto[]> {
    const baseUrl = "https://deprem.afad.gov.tr/apiv2/event/filter?";
    const end = new Date();
    const start = days >= 1 ? subDays(end, days) : subMinutes(end, 10);

    const response = await fetch(
      `${baseUrl}start=${start.toISOString()}&end=${end.toISOString()}`
    );
    const data = await response.json();

    return data.map((item: any) => ({
      eventID: item.eventID,
      rms: parseFloat(item.rms),
      location: item.location,
      latitude: parseFloat(item.latitude),
      longitude: parseFloat(item.longitude),
      depth: parseFloat(item.depth),
      type: item.type,
      magnitude: parseFloat(item.magnitude),
      country: item.country || "Türkiye",
      province: item.province,
      district: item.district,
      neighborhood: item.neighborhood ?? "",
      date: item.date,
      isEventUpdate: item.isEventUpdate,
      lastUpdateDate: item.lastUpdateDate
        ? new Date(item.lastUpdateDate)
        : null,
    }));
  }
}
