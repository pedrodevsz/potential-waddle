import "server-only";
import { MongoClient } from "mongodb";
import { ConfigurationError } from "./errors";

const state = globalThis as typeof globalThis & {
  portfolioMongo?: {
    uri: string;
    client: MongoClient;
    connecting?: Promise<MongoClient>;
  };
};

export function mongoConfigured() {
  return (
    /^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI ?? "") &&
    /^[a-zA-Z0-9_-]{1,63}$/.test(process.env.MONGODB_DB ?? "")
  );
}

export function getMongoClient() {
  if (!mongoConfigured()) throw new ConfigurationError();
  const uri = process.env.MONGODB_URI as string;
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) throw new ConfigurationError();
  if (!state.portfolioMongo || state.portfolioMongo.uri !== uri) {
    state.portfolioMongo = {
      uri,
      client: new MongoClient(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      }),
    };
  }
  return state.portfolioMongo;
}

export function getDatabaseHandle() {
  return getMongoClient().client.db(process.env.MONGODB_DB);
}

export async function getDatabase() {
  const current = getMongoClient();
  current.connecting ??= current.client.connect().catch((error: unknown) => {
    current.connecting = undefined;
    throw error;
  });
  await current.connecting;
  return getDatabaseHandle();
}
