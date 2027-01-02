import { roundTime } from './round_time';
import { getDateParts } from './time_zone';

type OffsetType = {
  hours: number;
  minutes: number;
};

export const computeTimeOffset = (
  time: { hours: number; minutes: number },
  referenceTime: string,
  timeZone: string
): OffsetType => {
  const reference = getDateParts(new Date(referenceTime), timeZone);
  const tsReference = reference.hours * 3600 + reference.minutes * 60 + reference.seconds;

  let offset = time.hours * 3600 + time.minutes * 60 - tsReference;
  const sign = offset < 0 ? -1 : 1;
  offset = Math.abs(offset);

  let hours = Math.floor(offset / 3600);
  let minutes = Math.round((offset - hours * 3600) / 60);

  if (sign < 0) {
    if (hours > 0) hours = -hours;
    minutes = -minutes;
  }

  return roundTime({ hours: hours, minutes: minutes });
};
