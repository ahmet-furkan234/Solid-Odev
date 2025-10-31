// src/services/afad.service.ts
import { inject, injectable } from "inversify";
import { BadRequestException } from "../../utils/appError.js";
import type {
  EarthquakeCountByDateDto,
  EarthquakeCountDto,
  EarthquakesMagnitudoDto,
} from "../../dtos/turkey.dto.js";
import type { IGenericResponse } from "../../base/genericResponse.interface.js";
import TYPES from "../../types.js";
import type { IAfadRepository } from "../../database/repositories/contracts/afad.repository.interface.js";
import { EarthQuake } from "../../database/entities/earthquake.js";
import { subDays } from "date-fns";
import { IAfadService } from "../contracts/afad.service.interface.js";
import { ICityRepository } from "../../database/repositories/contracts/city.repository.interface.js";

@injectable()
export class AfadService implements IAfadService {
  constructor(
    @inject(TYPES.IAfadRepository) private afadRepository: IAfadRepository,
    @inject(TYPES.ICityRepository) private cityRepository: ICityRepository
  ) {}

  //** ----------- PUBLIC API METHODS ----------- **/

  //* Büyük, orta, küçük grafiği için
  async getEarthquakesMagnitudoByCity(
    cityName: string,
    time: number
  ): Promise<IGenericResponse<EarthquakesMagnitudoDto>> {
    const [start, end] = this.setTime(time);
    const earthquakes = await this.afadRepository.getByCityAndTime(
      cityName,
      start,
      end
    );

    const magnitudeCount = earthquakes.reduce(
      (acc, e) => {
        const mag = e.magnitude;
        if (mag < 3) acc.small++;
        else if (mag < 5) acc.medium++;
        else acc.large++;
        return acc;
      },
      { small: 0, medium: 0, large: 0 }
    );

    return {
      message: "Depremler başarıyla getirildi",
      success: true,
      result: magnitudeCount,
    };
  }

  //* Harita renklendirmesi için şehir bazlı deprem sayısı
  async getEarthquakesCount(
    time: number
  ): Promise<IGenericResponse<EarthquakeCountDto[]>> {
    const earthquakes = await this.afadRepository.getRecentEarthquakes(time);
    const grouped = this.groupByCity(earthquakes);
    const groupedArray = this.recordToDtoArray(grouped);

    return {
      message: "Depremler başarıyla getirildi",
      success: true,
      result: groupedArray,
    };
  }

  //** Şehir bazlı son 30 günlük deprem sayısı için grafik verisi
  async getEarthquakeCountsByDateForCity(
    cityName: string
  ): Promise<IGenericResponse<EarthquakeCountByDateDto[]>> {
    const [start, end] = this.setTime(30);
    const earthquakes = await this.afadRepository.getByCityAndTime(
      cityName,
      start,
      end
    );

    const grouped = this.groupByDate(earthquakes);
    const last30Days = this.generateDateRange(start, end);

    const resultArray = last30Days.map((date) => ({
      date,
      count: grouped[date] || 0,
    }));

    return {
      message: "Deprem listesi başarıyla getirildi",
      success: true,
      result: resultArray,
    };
  }

  //* Data table verisi için
  async getEarthquakesByCity(
    cityName: string,
    time: number
  ): Promise<IGenericResponse<EarthQuake[]>> {
    const [start, end] = this.setTime(time);
    const earthquakes = await this.afadRepository.getByCityAndTime(
      cityName,
      start,
      end
    );

    return {
      message: "Deprem sayısı başarıyla getirildi",
      success: true,
      result: earthquakes,
    };
  }

  //* Şehir bazlı saatlik deprem dağılımı için grafik verisi
  async getEarthquakesTimeByCity(
    cityName: string,
    time: number
  ): Promise<IGenericResponse<Record<string, number>>> {
    const [start, end] = this.setTime(time);
    const earthquakes = await this.afadRepository.getByCityAndTime(
      cityName,
      start,
      end
    );

    const timeGroup = this.groupByHour(earthquakes);

    return {
      message: "Deprem sayısı başarıyla getirildi",
      success: true,
      result: timeGroup,
    };
  }

  //** Bölge bazlı deprem sayısı için
  async getEarthquakesCountByRegion(
    time: number
  ): Promise<IGenericResponse<Record<string, number>>> {
    // Tüm şehirleri (bölge bilgisiyle) al
    const cities = await this.cityRepository.getAll();
    const cityRegionMap = new Map<string, string>();
    cities.forEach((c) => cityRegionMap.set(c.cityName, c.region));

    const earthquakes = await this.afadRepository.getRecentEarthquakes(time);

    // Bölge bazlı gruplama
    const regionCounts: Record<string, number> = {};
    earthquakes.forEach((quake) => {
      const region = cityRegionMap.get(quake.province) || "Bilinmiyor";
      regionCounts[region] = (regionCounts[region] || 0) + 1;
    });

    return {
      message: "Bölge bazlı deprem sayısı başarıyla getirildi",
      success: true,
      result: regionCounts,
    };
  }

  //** Aynı bölgedeki en çok deprem olan 10 şehir için */
  async getTop10CitiesInSameRegion(
    cityName: string,
    time: number
  ): Promise<IGenericResponse<EarthquakeCountDto[]>> {
    // 1️⃣ Şehrin hangi bölgede olduğunu bul
    const city = await this.cityRepository.getByName(cityName);
    if (!city) throw new BadRequestException("Geçersiz şehir adı");

    // 2️⃣ Aynı bölgedeki tüm şehirleri getir
    const allCities = await this.cityRepository.getAll();
    const citiesInSameRegion = allCities
      .filter((c) => c.region === city.region)
      .map((c) => c.cityName);

    // 3️⃣ Belirtilen zaman aralığındaki depremleri getir
    const earthquakes = await this.afadRepository.getRecentEarthquakes(time);

    // 4️⃣ Bölgedeki şehirlerdeki depremleri filtrele
    const regionEarthquakes = earthquakes.filter((e) =>
      citiesInSameRegion.includes(e.province)
    );

    // 5️⃣ Şehir bazlı grupla ve sırala
    const grouped = this.groupByCity(regionEarthquakes);

    const sortedTop10 = Object.entries(grouped)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([cityName, count]) => ({ cityName, count }));

    return {
      message: `${city.region} bölgesindeki en çok deprem olan 10 şehir`,
      success: true,
      result: sortedTop10,
    };
  }

  //* Son 24 saatlik deprem özeti
  async getDailySummary(): Promise<
    IGenericResponse<{
      totalEarthquakes: number;
      largestEarthquake: { city: string; magnitude: number } | null;
      mostActiveCity: { city: string; count: number } | null;
      averageDepth: number;
    }>
  > {
    // 1️⃣ Son 24 saatin tarih aralığı
    const [start, end] = this.setTime(1);

    // 2️⃣ Depremleri çek
    const earthquakes = await this.afadRepository.getByDateRange(start, end);
    if (!earthquakes.length)
      return {
        message: "Son 24 saatte deprem kaydı bulunamadı",
        success: true,
        result: {
          totalEarthquakes: 0,
          largestEarthquake: null,
          mostActiveCity: null,
          averageDepth: 0,
        },
      };

    // 3️⃣ Toplam deprem sayısı
    const totalEarthquakes = earthquakes.length;

    // 4️⃣ En büyük deprem
    const largest = earthquakes.reduce((max, e) =>
      e.magnitude > max.magnitude ? e : max
    );

    // 5️⃣ Şehir bazlı grupla
    const groupedByCity = this.groupByCity(earthquakes);

    // 6️⃣ En aktif şehir
    const [mostActiveCity, maxCount] = Object.entries(groupedByCity).reduce(
      (max, [city, count]) => (count > max[1] ? [city, count] : max),
      ["", 0] as [string, number]
    );

    // 7️⃣ Ortalama derinlik
    const avgDepth =
      earthquakes.reduce((sum, e) => sum + e.depth, 0) / earthquakes.length;

    return {
      message: "Son 24 saatlik deprem özeti başarıyla getirildi",
      success: true,
      result: {
        totalEarthquakes,
        largestEarthquake: {
          city: largest.province,
          magnitude: largest.magnitude,
        },
        mostActiveCity: {
          city: mostActiveCity,
          count: maxCount,
        },
        averageDepth: parseFloat(avgDepth.toFixed(2)),
      },
    };
  }

  //** ----------- Helper Methods ----------- **/

  //** Zaman aralığını ayarlar */
  private setTime(days: number): [Date, Date] {
    const now = new Date();
    const allowed = [1, 7, 30];
    if (!allowed.includes(days))
      throw new BadRequestException("Geçersiz zaman aralığı");
    return [subDays(now, days), now];
  }

  //** Şehir bazlı deprem sayısı için */
  private groupByCity(data: EarthQuake[]): Record<string, number> {
    return data.reduce((acc, item) => {
      acc[item.province] = (acc[item.province] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  //** Tarih bazlı deprem sayısı için */
  private groupByDate(data: EarthQuake[]): Record<string, number> {
    return data.reduce((acc, item) => {
      const day = new Date(item.date).toISOString().split("T")[0];
      acc[day] = (acc[day] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  //** Saat bazlı deprem sayısı için */
  private groupByHour(data: EarthQuake[]): Record<string, number> {
    const acc: Record<string, number> = {};
    for (let i = 0; i < 24; i++) acc[String(i).padStart(2, "0")] = 0;
    data.forEach((item) => {
      const hour = String(new Date(item.date).getUTCHours()).padStart(2, "0");
      acc[hour]++;
    });
    return acc;
  }

  //** Record objesini DTO arrayine çevirir */
  private recordToDtoArray(
    record: Record<string, number>
  ): EarthquakeCountDto[] {
    return Object.entries(record).map(([cityName, count]) => ({
      cityName,
      count,
    }));
  }

  //** İki tarih arasındaki tüm tarihleri üretir */
  private generateDateRange(start: Date, end: Date): string[] {
    const dates: string[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      dates.push(d.toISOString().split("T")[0]);
    }
    return dates;
  }
}
