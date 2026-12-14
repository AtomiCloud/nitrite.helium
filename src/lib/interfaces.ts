import type { PlainDate } from '../util/plain_date.ts';
interface RetrieveResult {
  date: PlainDate;

  jToW: string[];

  wToJ: string[];
}

interface Auth {
  Token(): Promise<string>;
}

export type { RetrieveResult, Auth };
