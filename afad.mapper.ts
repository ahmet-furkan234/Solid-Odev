import { EarthQuake } from "../../database/entities/earthquake.js";
import { EarthquakeDto } from "../../dtos/turkey.dto.js";

export class AfadMapper {
  static dtoToEntities(dtos: EarthquakeDto[]): EarthQuake[] {
    return dtos.map((dto) => {
      const e = new EarthQuake();
      e.eventID = parseInt(dto.eventID);
      e.rms = parseFloat(dto.rms);
      e.location = dto.location;
      e.latitude = parseFloat(dto.latitude);
      e.longitude = parseFloat(dto.longitude);
      e.depth = parseFloat(dto.depth);
      e.type = dto.type;
      e.magnitude = parseFloat(dto.magnitude);
      e.country = dto.country;
      e.province = dto.province;
      e.district = dto.district;
      e.neighborhood = dto.neighborhood ?? "";
      e.date = new Date(dto.date);
      e.isEventUpdate = dto.isEventUpdate;
      e.lastUpdateDate = dto.lastUpdateDate
        ? new Date(dto.lastUpdateDate)
        : null;
      return e;
    });
  }
}
