import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { clinicAppointments, clinicConsultations, clinicPatients } from "../drizzle/schema";

const idPart = (id: number) => String(id).padStart(7, "0");

export async function listClinicWorkspace(organizationId: number, includeConsultations: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [patients, appointmentRows, consultationRows] = await Promise.all([
    db.select().from(clinicPatients).where(eq(clinicPatients.organizationId, organizationId)).orderBy(desc(clinicPatients.createdAt)).limit(300),
    db.select({ appointment: {
      id: clinicAppointments.id, organizationId: clinicAppointments.organizationId, patientId: clinicAppointments.patientId,
      appointmentNumber: clinicAppointments.appointmentNumber, practitioner: clinicAppointments.practitioner,
      appointmentType: clinicAppointments.appointmentType, scheduledAt: clinicAppointments.scheduledAt,
      status: clinicAppointments.status, createdBy: clinicAppointments.createdBy, createdAt: clinicAppointments.createdAt,
    }, fullName: clinicPatients.fullName, patientNumber: clinicPatients.patientNumber })
      .from(clinicAppointments)
      .innerJoin(clinicPatients, and(eq(clinicAppointments.patientId, clinicPatients.id), eq(clinicPatients.organizationId, organizationId)))
      .where(eq(clinicAppointments.organizationId, organizationId)).orderBy(desc(clinicAppointments.scheduledAt)).limit(500),
    includeConsultations
      ? db.select({ consultation: clinicConsultations, fullName: clinicPatients.fullName, patientNumber: clinicPatients.patientNumber })
        .from(clinicConsultations)
        .innerJoin(clinicPatients, and(eq(clinicConsultations.patientId, clinicPatients.id), eq(clinicPatients.organizationId, organizationId)))
        .where(eq(clinicConsultations.organizationId, organizationId)).orderBy(desc(clinicConsultations.createdAt)).limit(300)
      : Promise.resolve([]),
  ]);
  return {
    patients,
    appointments: appointmentRows.map(({ appointment, ...patient }) => ({ ...appointment, patient })),
    consultations: consultationRows.map(({ consultation, ...patient }) => ({ ...consultation, patient })),
  };
}

export async function createClinicPatient(organizationId: number, input: { fullName: string; phone?: string; birthDate?: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const inserted = await tx.insert(clinicPatients).values({ organizationId, patientNumber: `TMP-${randomUUID()}`, fullName: input.fullName, phone: input.phone || null, birthDate: input.birthDate || null });
    const id = Number(inserted[0].insertId);
    const patientNumber = `CAB-${idPart(id)}`;
    await tx.update(clinicPatients).set({ patientNumber }).where(and(eq(clinicPatients.id, id), eq(clinicPatients.organizationId, organizationId)));
    return { id, organizationId, patientNumber, fullName: input.fullName, phone: input.phone || null, birthDate: input.birthDate || null };
  });
}

export async function createClinicAppointment(organizationId: number, userOpenId: string, input: { patientId: number; practitioner?: string; appointmentType: string; scheduledAt: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const patients = await tx.select().from(clinicPatients).where(and(eq(clinicPatients.id, input.patientId), eq(clinicPatients.organizationId, organizationId))).limit(1);
    if (!patients[0]) throw new Error("Patient introuvable dans ce cabinet.");
    const inserted = await tx.insert(clinicAppointments).values({
      organizationId, patientId: input.patientId, appointmentNumber: `TMP-${randomUUID()}`,
      practitioner: input.practitioner || null, appointmentType: input.appointmentType,
      scheduledAt: new Date(input.scheduledAt), status: "scheduled", createdBy: userOpenId,
    });
    const id = Number(inserted[0].insertId);
    const appointmentNumber = `RDV-${idPart(id)}`;
    await tx.update(clinicAppointments).set({ appointmentNumber }).where(and(eq(clinicAppointments.id, id), eq(clinicAppointments.organizationId, organizationId)));
    return { id, appointmentNumber, scheduledAt: new Date(input.scheduledAt), status: "scheduled" as const, patient: patients[0] };
  });
}

const appointmentTransitions: Record<string, string[]> = {
  scheduled: ["confirmed", "arrived", "cancelled"],
  confirmed: ["arrived", "cancelled"],
  arrived: ["completed"],
  cancelled: [],
  completed: [],
};

export async function updateClinicAppointment(organizationId: number, appointmentId: number, status: "confirmed" | "arrived" | "cancelled" | "completed") {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const rows = await tx.select().from(clinicAppointments).where(and(eq(clinicAppointments.id, appointmentId), eq(clinicAppointments.organizationId, organizationId))).limit(1).for("update");
    const appointment = rows[0];
    if (!appointment) throw new Error("Rendez-vous introuvable dans ce cabinet.");
    if (!appointmentTransitions[appointment.status]?.includes(status)) throw new Error("Cette transition de rendez-vous n’est pas autorisée.");
    await tx.update(clinicAppointments).set({ status }).where(and(eq(clinicAppointments.id, appointmentId), eq(clinicAppointments.organizationId, organizationId)));
    return { success: true };
  });
}

export async function createClinicConsultation(organizationId: number, userOpenId: string, input: { patientId: number; appointmentId?: number; practitioner?: string; consultationType: string; notes: string }) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const patients = await tx.select().from(clinicPatients).where(and(eq(clinicPatients.id, input.patientId), eq(clinicPatients.organizationId, organizationId))).limit(1);
    if (!patients[0]) throw new Error("Patient introuvable dans ce cabinet.");
    if (input.appointmentId) {
      const appointments = await tx.select().from(clinicAppointments).where(and(
        eq(clinicAppointments.id, input.appointmentId), eq(clinicAppointments.organizationId, organizationId), eq(clinicAppointments.patientId, input.patientId),
      )).limit(1);
      if (!appointments[0]) throw new Error("Le rendez-vous ne correspond pas à ce patient et à ce cabinet.");
    }
    const inserted = await tx.insert(clinicConsultations).values({
      organizationId, patientId: input.patientId, appointmentId: input.appointmentId ?? null,
      practitioner: input.practitioner || null, consultationType: input.consultationType, notes: input.notes, createdBy: userOpenId,
    });
    return { id: Number(inserted[0].insertId), organizationId, patientId: input.patientId, appointmentId: input.appointmentId ?? null, createdAt: new Date() };
  });
}
