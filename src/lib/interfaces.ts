interface RetrieveResult {
  date: Date;

  jToW: string[];

  wToJ: string[];
}

interface Auth {
  Token(): Promise<string>;
}

export type { RetrieveResult, Auth };
