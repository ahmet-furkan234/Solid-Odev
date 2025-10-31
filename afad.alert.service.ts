import { inject, injectable } from "inversify";
import { LessThanOrEqual } from "typeorm";
import { IAfadRepository } from "../../database/repositories/contracts/afad.repository.interface.js";
import TYPES from "../../types.js";
import { IPublisherService } from "../contracts/publisher.service.interface.js";
import { IUserRepository } from "../../database/repositories/contracts/user.repository.interface.js";
import { EarthquakeMailDto } from "../../dtos/turkey.dto.js";
import { IAfadAlertService } from "../contracts/afad.alert.service.interface.js";

@injectable()
export class AfadAlertService implements IAfadAlertService {
  constructor(
    @inject(TYPES.IAfadRepository) private afadRepository: IAfadRepository,
    @inject(TYPES.IUserRepository) private userRepository: IUserRepository,
    @inject(TYPES.IPublisherService) private publisherService: IPublisherService
  ) {}

  //* Yeni gelen depremleri kontrol eder ve ilgili kullanıcılara mail gönderir. */

  async handleNewEarthquakes(newEarthquakesEntities: any[]): Promise<void> {
    for (const earthquake of newEarthquakesEntities) {
      const mails = await this.userRepository.findByCityAndMagnitude({
        where: {
          minMagnitude: LessThanOrEqual(earthquake.magnitude),
          isActive: true,
          city: { cityName: earthquake.province },
          // maxDistance: LessThanOrEqual(earthquake.depth), // Eğer gerekirse eklenebilir
        },
        relations: ["user"],
      });

      if (mails.length > 0) {
        mails.forEach((user) => {
          const earthquakeData: EarthquakeMailDto = {
            body: {
              email: user.user.email,
              firstName: user.user.firstName,
              magnitude: earthquake.magnitude,
              location: earthquake.location,
              date: earthquake.date,
              depth: earthquake.depth,
            },
            routingKey: "earthquake.mail.alert",
          };

          this.publisherService.publishMailEvent(earthquakeData);
        });
      }
    }
  }
}
