import Human, { type Config, type Result } from "@vladmandic/human";

let humanInstance: Human | null = null;
let initPromise: Promise<Human> | null = null;

const humanConfig: Partial<Config> = {
  modelBasePath: "/models-human",
  backend: "webgl",
  cacheModels: true,
  debug: false,
  async: true,
  warmup: "face",
  face: {
    enabled: true,
    detector: {
      enabled: true,
      maxDetected: 1,
      minConfidence: 0.5,
      rotation: true,
    },
    mesh: { enabled: true },
    description: { enabled: true }, // face embedding (tanish vektori)
    antispoof: { enabled: true },
    liveness: { enabled: true },
    emotion: { enabled: false },
    iris: { enabled: false },
  },
  body: { enabled: false },
  hand: { enabled: false },
  object: { enabled: false },
  gesture: { enabled: false },
};

export async function getHuman(): Promise<Human> {
  if (humanInstance) return humanInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const h = new Human(humanConfig);
      await h.load();
      await h.warmup();
      humanInstance = h;
      return h;
    })();
  }
  return initPromise;
}

export async function detectFaceHuman(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<Result> {
  const h = await getHuman();
  return h.detect(input);
}

/**
 * Ikki yuz vektori orasidagi o'xshashlikni 0..100% ko'rinishda qaytaradi
 */
export function compareEmbeddingsHuman(a: number[], b: number[]): number {
  if (!humanInstance) return 0;
  const score = humanInstance.match.similarity(a, b);
  return Math.round(Math.max(0, Math.min(1, score)) * 100);
}
