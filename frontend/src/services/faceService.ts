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
    .detectSingleFace(source, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 }))
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection?.descriptor) return null;
  return Array.from(detection.descriptor);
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
  const pct = Math.max(0, Math.min(100, (1 - distance / 0.85) * 100));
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
    minSimilarity = 90
  ): FaceMatchCandidate[] {
    const bestByStudent = new Map<string, FaceMatchCandidate>();

    for (const row of orgDescriptors) {
      if (!Array.isArray(row.descriptor) || row.descriptor.length === 0) continue;
      const dist = euclideanDistance(probeDescriptor, row.descriptor);
      const similarity = distanceToSimilarityPct(dist);
      if (similarity < minSimilarity) continue;

      const prev = bestByStudent.get(row.student_id);
      if (!prev || similarity > prev.similarity) {
        bestByStudent.set(row.student_id, {
          student_id: row.student_id,
          similarity,
          sample_index: row.sample_index,
        });
      }
    }

    return Array.from(bestByStudent.values()).sort((a, b) => b.similarity - a.similarity);
  },
};
