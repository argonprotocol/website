import { JsonExt } from '@argonprotocol/apps-core/src/JsonExt';
import { reactive } from 'vue';
import { type IBasicsRecord } from "@/interfaces/IBasicsRecord";
import { defaultBasicsRecord } from '@/interfaces/IBasicsRecord';
import type IArgonCirculationRecord from "@/interfaces/IArgonCirculationRecord";
import NetworkName from '@/lib/NetworkName';
import mainnetSnapshot from '../../public/data/argonBasics.mainnet.json';
import testnetSnapshot from '../../public/data/argonBasics.testnet.json';

export { default as NetworkName } from '@/lib/NetworkName';

const CHAIN_NAME = NetworkName.mainnet;

export default class Data {
  private static _basics = reactive(this.parseBasics(JSON.stringify(mainnetSnapshot)));
  private static _basicsPromise: Promise<IBasicsRecord> | undefined;
  private static _hasFetched = false;

  static snapshot(chain: NetworkName = CHAIN_NAME): IBasicsRecord {
    return chain === NetworkName.testnet
      ? this.parseBasics(JSON.stringify(testnetSnapshot))
      : this._basics;
  }

  static async fetchNetworkBasics(chain: NetworkName): Promise<IBasicsRecord> {
    if (chain === CHAIN_NAME) return this.fetchBasics();
    try {
      const response = await fetch(`/data/argonBasics.${chain}.json`);
      if (!response.ok) throw new Error(`Unable to load basics (${response.status})`);
      return this.parseBasics(await response.text());
    } catch {
      return this.snapshot(chain);
    }
  }

  static async load(): Promise<void> {
    await this.fetchBasics();
  }

  static get basics(): IBasicsRecord {
    if (!this._basics) {
      throw new Error('Data.load() must complete before accessing basics');
    }

    return this._basics;
  }

  static async fetchArgonCirculation(): Promise<IArgonCirculationRecord> {
    const res = await fetch(`/data/argonCirculation.${CHAIN_NAME}.json`);
    return JsonExt.parse(await res.text());
  }

  static async fetchBasics(): Promise<IBasicsRecord> {
    if (this._hasFetched) return this._basics;
    if (this._basicsPromise) return this._basicsPromise;

    this._basicsPromise = fetch(`/data/argonBasics.${CHAIN_NAME}.json`)
      .then(async res => {
        if (!res.ok) {
          throw new Error(`Unable to load Argon basics (${res.status} ${res.statusText})`);
        }

        const basics = this.parseBasics(await res.text());
        Object.assign(this._basics, basics);
        this._hasFetched = true;
        return this._basics;
      })
      .catch(() => this._basics)
      .finally(() => {
        this._basicsPromise = undefined;
      });

    return this._basicsPromise;
  }

  private static parseBasics(source: string): IBasicsRecord {
    const value = JsonExt.parse<Partial<IBasicsRecord>>(source);
    return {
      ...defaultBasicsRecord,
      ...value,
      microgonsInCirculation: { ...defaultBasicsRecord.microgonsInCirculation, ...value.microgonsInCirculation },
      mining: { ...defaultBasicsRecord.mining, ...value.mining },
      vaulting: { ...defaultBasicsRecord.vaulting, ...value.vaulting },
    };
  }
}
