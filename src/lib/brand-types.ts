export interface RawRunShipment {
  n: number;
  job: number;
  area: string;
  recv: string;
  cust: string;
  cod: number;
  trk: string;
  s: string;
  drv: string;
}

export interface RawSmsShipment {
  n: number;
  area: string;
  phone: string;
  cod: number;
  trk: string;
  rem: string;
  type: string;
  warn?: string;
}

export interface RawIntlShipment {
  n: number;
  phone: string;
  country: string;
  area: string;
  cod: number;
  trk: string;
  job: number;
  rem: string;
  note?: string;
}

export interface NovLedgerDay {
  d: number;
  s: 'work' | 'off' | 'broken' | 'pending';
  delivered?: number;
  rate?: number;
  fuel?: number;
  fuelDefault?: boolean;
  fuelMissing?: boolean;
  food?: number;
  other?: number | Array<{ item: string; amt: number }>;
  special?: Array<{ item: string; amt: number }>;
  car?: Array<{ item: string; amt: number }>;
  fines?: Array<{ item: string; amt: number }>;
  finePaid?: Array<{ item: string; amt: number }>;
  finePay?: number;
  sys?: { total: number; attempted?: number; cod?: number; cancel?: number };
  note?: string;
  extra?: number;
}
