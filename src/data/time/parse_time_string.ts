import { Time, TimeMode } from '../../types';
import { roundTime } from './round_time';
import { getDateParts } from './time_zone';

// Schedule times are on the server's clock. So pass the server time zone to read a timestamp (sunrise or sunset of
// sun.sun), also when the user profile is set to the browser time zone.
export const parseTimeString = (string: string, timeZone?: string): Time => {
  if (string.match(/^([0-9:]+)$/)) {
    const parts = string.split(':').map(Number);
    const time = roundTime({ hours: parts[0], minutes: parts[1], seconds: parts[2] });

    return {
      mode: TimeMode.Fixed,
      hours: time.hours,
      minutes: time.minutes,
    };
  }

  const match = string.match(/^([a-z]+)([\+|-]{1})([0-9:]+)$/);
  if (match) {
    let parts = match[3].split(':').map(Number);
    const time = roundTime({ hours: parts[0], minutes: parts[1], seconds: parts[2] });
    let hours = time.hours;
    let minutes = time.minutes;
    if (match[2] == '-') {
      if (hours > 0) hours = -hours;
      minutes = -minutes;
    }
    return {
      mode: match[1] == 'sunrise' ? TimeMode.Sunrise : TimeMode.Sunset,
      hours: hours,
      minutes: minutes,
    };
  }

  const time = roundTime(getDateParts(new Date(string), timeZone));
  return {
    mode: TimeMode.Fixed,
    hours: time.hours,
    minutes: time.minutes,
  };
};
