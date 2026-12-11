import { type Currency, formatMoney } from "../format/money";
import { type AirportTimeStyle, formatAirportTime } from "../format/time";

/** An amount held in minor units, shown with its currency code in tabular figures. */
export function Money({ minor, currency }: { minor: number; currency: Currency }) {
  return <span className="num">{formatMoney(minor, currency)}</span>;
}

/** A stored UTC instant, shown in the Airport's time zone. The zone is in the tooltip and the machine value. */
export function AirportTime({ value, timeZone, style = "datetime" }: { value: string; timeZone: string; style?: AirportTimeStyle }) {
  return (
    <time dateTime={value} title={`${timeZone} time`} className="num">
      {formatAirportTime(value, timeZone, style)}
    </time>
  );
}
