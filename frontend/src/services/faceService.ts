import * as faceapi from '@vladmandic/face-api';
import { db } from './supabase';

export interface FaceDescriptorRow {
  id: string;
  organization_id: string;
  student_id: string;
  sample_index: number;
  descriptor: number[];
  model_version: string;
}

export interface FaceMatchCandidate {
  student_id: string;
  similarity: number;
  sample_index: number;
}

const MODEL_URL = '/models';
const MODEL_VERSION = 'vladmandic-face-api-v1';

let modelsLoaded = false;
let loadingPromise: Promise<void> | null = null;

export async function ensureFaceModelsLoaded(): Promise<void> {
  if (modelsLoaded) return;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    modelsLoaded = true;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

export async function extractFaceDescriptor(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<number[] | null> {
  await ensureFaceModelsLoaded();
  const detection = await faceapi
    .detectSingleFace(source, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection?.descriptor) return null;
  return Array.from(detection.descriptor);
}

function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (!norm || !Number.isFinite(norm)) return vec;
  return vec.map((v) => v / norm);
}

function cosineSimilarityPct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  const na = normalizeVector(a);
  const nb = normalizeVector(b);
  let dot = 0;
  for (let i = 0; i < len; i++) dot += na[i] * nb[i];
  const sim = Math.max(0, Math.min(1, (dot + 1) / 2));
  return Number((sim * 100).toFixed(1));
}

function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 999;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function distanceToSimilarityPct(distance: number): number {
  const pct = Math.max(0, Math.min(100, (1 - distance / 0.65) * 100));
  return Number(pct.toFixed(1));
}

export async function captureStudentSamples(
  video: HTMLVideoElement,
  options?: { durationMs?: number; maxSamples?: number; minDistance?: number }
): Promise<number[][]> {
  const durationMs = options?.durationMs ?? 3500;
  const maxSamples = options?.maxSamples ?? 3;
  const minDistance = options?.minDistance ?? 0.14;

  await ensureFaceModelsLoaded();

  const samples: number[][] = [];
  const startedAt = Date.now();

  while (Date.now() - startedAt < durationMs && samples.length < maxSamples) {
    if (video.readyState >= 2) {
      const vec = await extractFaceDescriptor(video);
      if (vec && vec.length >= 64) {
        const isDistinct = samples.every((existing) => euclideanDistance(existing, vec) >= minDistance);
        if (isDistinct || samples.length === 0) {
          samples.push(vec);
        }
      }
    }
    await new Promise((r) => setTimeout(r, 220));
  }

  return samples;
}

export const faceService = {
  async getStudentDescriptors(organizationId: string, studentId: string): Promise<FaceDescriptorRow[]> {
    const { data, error } = await db()
      .from('student_face_descriptors')
      .select('id, organization_id, student_id, sample_index, descriptor, model_version')
      .eq('organization_id', organizationId)
      .eq('student_id', studentId)
      .order('sample_index', { ascending: true });

    if (error) throw error;
    return (data ?? []) as FaceDescriptorRow[];
  },

  async saveStudentSamples(
    organizationId: string,
    studentId: string,
    samples: number[][]
  ): Promise<FaceDescriptorRow[]> {
    const limited = samples.slice(0, 3);
    if (limited.length === 0) {
      throw new Error('Yuz namunasi olinmadi');
    }

    const payload = limited.map((descriptor, idx) => ({
      organization_id: organizationId,
      student_id: studentId,
      sample_index: idx + 1,
      descriptor,
      model_version: MODEL_VERSION,
    }));

    const { data, error } = await db()
      .from('student_face_descriptors')
      .upsert(payload, { onConflict: 'organization_id,student_id,sample_index' })
      .select('id, organization_id, student_id, sample_index, descriptor, model_version');

    if (error) throw error;
    return (data ?? []) as FaceDescriptorRow[];
  },
    async saveHumanSamples(
      organizationId: string,
      studentId: string,
      embeddings: number[][]
    ): Promise<FaceDescriptorRow[]> {
      const limited = embeddings
        .filter((vec) => Array.isArray(vec) && vec.length >= 64)
        .slice(0, 3);
      if (limited.length === 0) return [];

      const payload = limited.map((descriptor, idx) => ({
        organization_id: organizationId,
        student_id: studentId,
        sample_index: idx + 1,
        descriptor,
        model_version: 'vladmandic-human-faceres-v1',
      }));

      const { data, error } = await db()
        .from('student_face_descriptors')
        .upsert(payload, { onConflict: 'organization_id,student_id,sample_index' })
        .select('id, organization_id, student_id, sample_index, descriptor, model_version');

      if (error) throw error;
      return (data ?? []) as FaceDescriptorRow[];
    },



  async deleteStudentDescriptors(organizationId: string, studentId: string): Promise<void> {
    const { error } = await db()
      .from('student_face_descriptors')
      .delete()
      .eq('organization_id', organizationId)
      .eq('student_id', studentId);

    if (error) throw error;
  },

  async listOrgDescriptors(organizationId: string): Promise<FaceDescriptorRow[]> {
    const { data, error } = await db()
      .from('student_face_descriptors')
      .select('id, organization_id, student_id, sample_index, descriptor, model_version')
      .eq('organization_id', organizationId);

    if (error) throw error;
    return (data ?? []) as FaceDescriptorRow[];
  },

  findMatchesAboveThreshold(
    probeDescriptor: number[],
    orgDescriptors: FaceDescriptorRow[],
    minSimilarity = 80
  ): FaceMatchCandidate[] {
    const byStudent = new Map<string, { bestSim: number; bestSample: number; sumSim: number; count: number }>();

    for (const row of orgDescriptors) {
      if (!Array.isArray(row.descriptor) || row.descriptor.length === 0) continue;
      const dist = euclideanDistance(probeDescriptor, row.descriptor);
      const eucSim = distanceToSimilarityPct(dist);
      const cosSim = cosineSimilarityPct(probeDescriptor, row.descriptor);
      const combinedSim = Number((eucSim * 0.6 + cosSim * 0.4).toFixed(1));

      const prev = byStudent.get(row.student_id);
      if (!prev) {
        byStudent.set(row.student_id, {
          bestSim: combinedSim,
          bestSample: row.sample_index,
          sumSim: combinedSim,
          count: 1,
        });
      } else {
        prev.sumSim += combinedSim;
        prev.count += 1;
        if (combinedSim > prev.bestSim) {
          prev.bestSim = combinedSim;
          prev.bestSample = row.sample_index;
        }
      }
    }

    const results: FaceMatchCandidate[] = [];
    for (const [student_id, info] of byStudent.entries()) {
      const avgSim = info.sumSim / info.count;
      const finalSim = Number((info.bestSim * 0.75 + avgSim * 0.25).toFixed(1));
      if (finalSim >= minSimilarity) {
        results.push({
          student_id,
          similarity: finalSim,
          sample_index: info.bestSample,
        });
      }
    }

    return results.sort((a, b) => b.similarity - a.similarity);
  },
};

export interface ProfileFaceDescriptorRow {
  id: string;
  profile_id: string;
  descriptor: number[];
  created_at?: string;
  updated_at?: string;
}

export const profileFaceService = {
  async getAll(): Promise<ProfileFaceDescriptorRow[]> {
    const { data, error } = await db()
      .from('profile_face_descriptors')
      .select('id, profile_id, descriptor, created_at, updated_at');

    if (error) throw error;
    return (data ?? []) as ProfileFaceDescriptorRow[];
  },

  async getByProfileId(profileId: string): Promise<ProfileFaceDescriptorRow | null> {
    const { data, error } = await db()
      .from('profile_face_descriptors')
      .select('id, profile_id, descriptor, created_at, updated_at')
      .eq('profile_id', profileId)
      .maybeSingle();

    if (error) throw error;
    return (data ?? null) as ProfileFaceDescriptorRow | null;
  },

  async saveDescriptor(profileId: string, descriptor: number[]): Promise<ProfileFaceDescriptorRow> {
    if (!Array.isArray(descriptor) || descriptor.length < 64) {
      throw new Error('Yuz namunasi noto‘g‘ri yoki olinmadi');
    }

    const { data, error } = await db()
      .from('profile_face_descriptors')
      .upsert(
        {
          profile_id: profileId,
          descriptor,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'profile_id' }
      )
      .select('id, profile_id, descriptor, created_at, updated_at')
      .single();

    if (error) throw error;
    return data as ProfileFaceDescriptorRow;
  },

  async deleteByProfileId(profileId: string): Promise<void> {
    const { error } = await db()
      .from('profile_face_descriptors')
      .delete()
      .eq('profile_id', profileId);

    if (error) throw error;
  },
};
