import { and, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { labPatients, labPayments, labRequestItems, labRequests, labSamples, labTests } from "../drizzle/schema";
import { UserFacingError } from "./_core/userError";

function cents(value: string | number): number {
  const [whole, fraction = ""] = String(value).split(".");
  return Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
}
function amount(value: number): string {
  return (value / 100).toFixed(2);
}
const idPart = (id: number) => String(id).padStart(7, "0");

export async function listLabWorkspace(organizationId: number, includeResults: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [patients, tests, requestRows, samples, items, payments] = await Promise.all([
    db.select().from(labPatients).where(eq(labPatients.organizationId, organizationId)).orderBy(desc(labPatients.createdAt)).limit(300),
    db.select().from(labTests).where(eq(labTests.organizationId, organizationId)).orderBy(labTests.name).limit(300),
    db.select({ request: labRequests, patientName: labPatients.fullName, patientNumber: labPatients.patientNumber, patientPhone: labPatients.phone, birthDate: labPatients.birthDate })
      .from(labRequests).innerJoin(labPatients, and(eq(labRequests.patientId, labPatients.id), eq(labPatients.organizationId, organizationId)))
      .where(eq(labRequests.organizationId, organizationId)).orderBy(desc(labRequests.createdAt)).limit(200),
    db.select().from(labSamples).where(eq(labSamples.organizationId, organizationId)).orderBy(desc(labSamples.createdAt)).limit(500),
    db.select().from(labRequestItems).where(eq(labRequestItems.organizationId, organizationId)).orderBy(desc(labRequestItems.createdAt)).limit(1000),
    db.select().from(labPayments).where(eq(labPayments.organizationId, organizationId)).orderBy(desc(labPayments.createdAt)).limit(1000),
  ]);
  const safeItems = includeResults ? items : items.map(item => ({ ...item, result: undefined, validatedBy: undefined, validatedAt: undefined }));
  return {
    patients,
    tests,
    requests: requestRows.map(({ request, ...patient }) => ({ ...request, patient })),
    samples,
    items: safeItems,
    payments,
  };
}

export async function createLabPatient(organizationId: number, input: { fullName: string; phone?: string; birthDate?: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const temp = `TMP-${randomUUID()}`;
    const inserted = await tx.insert(labPatients).values({ organizationId, patientNumber: temp, fullName: input.fullName, phone: input.phone || null, birthDate: input.birthDate || null });
    const id = Number(inserted[0].insertId);
    const patientNumber = `PAT-${idPart(id)}`;
    await tx.update(labPatients).set({ patientNumber }).where(and(eq(labPatients.id, id), eq(labPatients.organizationId, organizationId)));
    return { id, organizationId, patientNumber, fullName: input.fullName, phone: input.phone || null, birthDate: input.birthDate || null };
  });
}

export async function createLabTest(organizationId: number, input: { code: string; name: string; sampleType: string; unit?: string; referenceRange?: string; price: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const inserted = await db.insert(labTests).values({ organizationId, ...input, unit: input.unit || null, referenceRange: input.referenceRange || null, active: true });
  return { id: Number(inserted[0].insertId), organizationId, ...input, active: true };
}

export async function createLabRequest(organizationId: number, userOpenId: string, input: { patientId: number; prescriber?: string; priority: "routine" | "urgent"; testIds: number[] }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const patient = await tx.select().from(labPatients).where(and(eq(labPatients.id, input.patientId), eq(labPatients.organizationId, organizationId))).limit(1);
    if (!patient.length) throw new UserFacingError("Patient introuvable dans cet établissement.");
    const tests = await tx.select().from(labTests).where(and(eq(labTests.organizationId, organizationId), eq(labTests.active, true), inArray(labTests.id, input.testIds)));
    if (tests.length !== input.testIds.length) throw new UserFacingError("Une ou plusieurs analyses ne sont pas disponibles pour cet établissement.");
    const totalCents = tests.reduce((total, test) => total + cents(test.price), 0);
    const tempRequestNumber = `TMP-${randomUUID()}`;
    const inserted = await tx.insert(labRequests).values({
      organizationId, patientId: input.patientId, requestNumber: tempRequestNumber,
      prescriber: input.prescriber || null, priority: input.priority, status: "open", total: amount(totalCents), createdBy: userOpenId,
    });
    const requestId = Number(inserted[0].insertId);
    const requestNumber = `LAB-${idPart(requestId)}`;
    await tx.update(labRequests).set({ requestNumber }).where(and(eq(labRequests.id, requestId), eq(labRequests.organizationId, organizationId)));
    const groups = new Map<string, typeof tests>();
    for (const test of tests) groups.set(test.sampleType, [...(groups.get(test.sampleType) ?? []), test]);
    for (const [sampleType, groupTests] of groups) {
      const sampleTemp = `TMP-${crypto.randomUUID()}`;
      const sampleInsert = await tx.insert(labSamples).values({ organizationId, requestId, sampleNumber: sampleTemp, sampleType, status: "pending" });
      const sampleId = Number(sampleInsert[0].insertId);
      const sampleNumber = `ECH-${idPart(sampleId)}`;
      await tx.update(labSamples).set({ sampleNumber }).where(and(eq(labSamples.id, sampleId), eq(labSamples.organizationId, organizationId)));
      await tx.insert(labRequestItems).values(groupTests.map(test => ({
        organizationId, requestId, sampleId, testId: test.id, analysisName: test.name,
        unit: test.unit, referenceRange: test.referenceRange, price: test.price, status: "pending" as const,
      })));
    }
    return { id: requestId, requestNumber, total: amount(totalCents), patient: patient[0] };
  });
}

const sampleTransitions: Record<string, string[]> = {
  pending: ["received", "rejected"],
  received: ["processing", "rejected"],
  processing: ["rejected"],
  rejected: ["received"],
  complete: [],
};
export async function updateLabSample(organizationId: number, sampleId: number, status: "received" | "processing" | "rejected", note?: string, collectedAtInput?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select().from(labSamples).where(and(eq(labSamples.id, sampleId), eq(labSamples.organizationId, organizationId))).limit(1).for("update");
    const sample = rows[0];
    if (!sample) throw new UserFacingError("Échantillon introuvable dans cet établissement.");
    if (!sampleTransitions[sample.status]?.includes(status)) throw new UserFacingError("Cette transition d’état d’échantillon n’est pas autorisée.");
    if (status === "rejected") {
      const sampleItems = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.sampleId, sampleId), eq(labRequestItems.organizationId, organizationId)));
      if (sampleItems.some(item => item.status !== "pending")) throw new UserFacingError("Un échantillon avec des résultats saisis ne peut pas être rejeté.");
    }
    const now = new Date();
    const collectedAt = collectedAtInput ? new Date(collectedAtInput) : sample.collectedAt ?? now;
    if (Number.isNaN(collectedAt.getTime())) throw new UserFacingError("Date de prélèvement invalide.");
    const rejectionNote = status === "rejected" && note
      ? [sample.note, note].filter(Boolean).join(" · ").slice(-500)
      : sample.note;
    await tx.update(labSamples).set({
      status,
      note: rejectionNote,
      ...(status === "received" ? { collectedAt, receivedAt: now } : {}),
    }).where(and(eq(labSamples.id, sampleId), eq(labSamples.organizationId, organizationId)));
    const request = await tx.select().from(labRequests).where(and(eq(labRequests.id, sample.requestId), eq(labRequests.organizationId, organizationId))).limit(1);
    if (request[0] && request[0].status !== "results_ready" && request[0].status !== "validated") {
      await tx.update(labRequests).set({ status: "in_progress" }).where(and(eq(labRequests.id, sample.requestId), eq(labRequests.organizationId, organizationId)));
    }
    return { success: true };
  });
}

export async function saveLabResult(organizationId: number, userOpenId: string, itemId: number, result: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.id, itemId), eq(labRequestItems.organizationId, organizationId))).limit(1).for("update");
    const item = rows[0];
    if (!item) throw new UserFacingError("Analyse introuvable dans cet établissement.");
    if (item.status === "validated") throw new UserFacingError("Un résultat validé ne peut pas être modifié.");
    const sampleRows = await tx.select().from(labSamples).where(and(eq(labSamples.id, item.sampleId), eq(labSamples.organizationId, organizationId))).limit(1);
    if (sampleRows[0]?.status !== "processing") throw new UserFacingError("Le prélèvement doit être passé « en analyse » avant la saisie d’un résultat.");
    await tx.update(labRequestItems).set({ result, enteredBy: userOpenId, status: "entered", validatedBy: null, validatedAt: null })
      .where(and(eq(labRequestItems.id, itemId), eq(labRequestItems.organizationId, organizationId)));
    const all = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.requestId, item.requestId), eq(labRequestItems.organizationId, organizationId)));
    const ready = all.length > 0 && all.every(row => row.id === item.id || Boolean(row.result?.trim()));
    const req = await tx.select().from(labRequests).where(and(eq(labRequests.id, item.requestId), eq(labRequests.organizationId, organizationId))).limit(1);
    if (ready && req[0]?.status !== "validated") await tx.update(labRequests).set({ status: "results_ready" }).where(and(eq(labRequests.id, item.requestId), eq(labRequests.organizationId, organizationId)));
    return { success: true };
  });
}

export async function validateLabResult(organizationId: number, userOpenId: string, itemId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.id, itemId), eq(labRequestItems.organizationId, organizationId))).limit(1).for("update");
    const item = rows[0];
    if (!item) throw new UserFacingError("Analyse introuvable dans cet établissement.");
    if (item.status !== "entered") throw new UserFacingError("Saisissez puis enregistrez un résultat avant de le valider.");
    if (!item.result?.trim()) throw new UserFacingError("Saisissez un résultat avant de le valider.");
    const sampleRows = await tx.select().from(labSamples).where(and(eq(labSamples.id, item.sampleId), eq(labSamples.organizationId, organizationId))).limit(1);
    if (sampleRows[0]?.status !== "processing") throw new UserFacingError("Seuls les résultats d’un échantillon en analyse peuvent être validés.");
    await tx.update(labRequestItems).set({ status: "validated", validatedBy: userOpenId, validatedAt: new Date() })
      .where(and(eq(labRequestItems.id, itemId), eq(labRequestItems.organizationId, organizationId)));
    const sampleItems = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.sampleId, item.sampleId), eq(labRequestItems.organizationId, organizationId)));
    if (sampleItems.every(row => row.id === item.id || row.status === "validated")) {
      await tx.update(labSamples).set({ status: "complete" }).where(and(eq(labSamples.id, item.sampleId), eq(labSamples.organizationId, organizationId)));
    }
    const all = await tx.select().from(labRequestItems).where(and(eq(labRequestItems.requestId, item.requestId), eq(labRequestItems.organizationId, organizationId)));
    if (all.every(row => row.id === item.id || row.status === "validated")) {
      await tx.update(labRequests).set({ status: "validated" }).where(and(eq(labRequests.id, item.requestId), eq(labRequests.organizationId, organizationId)));
    }
    return { success: true };
  });
}

export async function createLabPayment(organizationId: number, userOpenId: string, requestId: number, paymentAmount: string, paymentMethod: "cash" | "card" | "transfer") {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select().from(labRequests).where(and(eq(labRequests.id, requestId), eq(labRequests.organizationId, organizationId))).limit(1).for("update");
    const request = rows[0];
    if (!request) throw new UserFacingError("Demande introuvable dans cet établissement.");
    const payments = await tx.select().from(labPayments).where(and(eq(labPayments.requestId, requestId), eq(labPayments.organizationId, organizationId)));
    const paidCents = payments.reduce((sum, item) => sum + cents(item.amount), 0);
    const paymentCents = cents(paymentAmount);
    const dueCents = cents(request.total) - paidCents;
    if (paymentCents <= 0 || paymentCents > dueCents) throw new UserFacingError("Le versement doit être positif et ne peut pas dépasser le solde dû.");
    const temp = `TMP-${randomUUID()}`;
    const inserted = await tx.insert(labPayments).values({ organizationId, requestId, receiptNumber: temp, amount: amount(paymentCents), balanceAfter: amount(dueCents - paymentCents), paymentMethod, createdBy: userOpenId });
    const paymentId = Number(inserted[0].insertId);
    const receiptNumber = `REC-${idPart(paymentId)}`;
    await tx.update(labPayments).set({ receiptNumber }).where(and(eq(labPayments.id, paymentId), eq(labPayments.organizationId, organizationId)));
    return { id: paymentId, receiptNumber, amount: amount(paymentCents), total: request.total, paidTotal: amount(paidCents + paymentCents), balanceAfter: amount(dueCents - paymentCents), paymentMethod };
  });
}
