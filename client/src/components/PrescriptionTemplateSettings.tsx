import { useState, type ChangeEvent } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { loadPrintTemplate, savePrintTemplate, saveWatermarkImage, defaultMedicalEmblem, type PrintTemplate } from "@/lib/print-template";

type OrganizationDetails = { id: number; name?: string; phone?: string | null; address?: string | null };

const watermarkFromFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { reject(new Error("Choisissez une image PNG, JPEG ou WebP.")); return; }
  if (file.size > 5 * 1024 * 1024) { reject(new Error("L’image doit faire moins de 5 Mo.")); return; }
  const source = URL.createObjectURL(file);
  const image = new Image();
  const fail = () => { URL.revokeObjectURL(source); reject(new Error("Impossible de lire cette image.")); };
  image.onerror = fail;
  image.onload = () => {
    try {
      const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Le traitement de l’image n’est pas disponible.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/webp", 0.8);
      if (data.length > 1_200_000) throw new Error("Image trop lourde après compression; choisissez une image plus légère.");
      URL.revokeObjectURL(source);
      resolve(data);
    } catch (error) { URL.revokeObjectURL(source); reject(error); }
  };
  image.src = source;
});

export function PrescriptionTemplateSettings({ organization }: { organization: OrganizationDetails }) {
  const [template, setTemplate] = useState<PrintTemplate>(() => loadPrintTemplate(organization.id));
  const [busy, setBusy] = useState(false);
  const update = (key: keyof PrintTemplate, value: string) => setTemplate(previous => {
    const next = { ...previous, [key]: value };
    savePrintTemplate(organization.id, next);
    return next;
  });
  const chooseImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const watermarkImage = await watermarkFromFile(file);
      saveWatermarkImage(organization.id, watermarkImage);
      setTemplate(previous => {
        const next = { ...previous, watermarkImage };
        savePrintTemplate(organization.id, next);
        return next;
      });
      toast.success("Emblème et filigrane enregistrés sur cet appareil.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Image invalide.");
    } finally {
      setBusy(false);
    }
  };
  const restoreDefaultImage = () => {
    saveWatermarkImage(organization.id, "");
    setTemplate(previous => {
      const next = { ...previous, watermarkImage: "" };
      savePrintTemplate(organization.id, next);
      return next;
    });
  };
  const image = template.watermarkImage || defaultMedicalEmblem;
  const practitionerName = template.headerName || organization.name || "Nom du praticien";
  const footer = template.footer || organization.address || "Adresse du cabinet";

  return <section className="nx-panel nx-print-settings nx-clinic-print-settings">
    <div className="nx-panel-title"><div><span className="nx-eyebrow">03 · CABINET MÉDICAL</span><h2>Modèle d’impression des ordonnances</h2></div></div>
    <p className="nx-empty-note">Ces réglages s’appliquent à l’aperçu et à l’impression des ordonnances du cabinet. Ils sont mémorisés dans ce navigateur.</p>
    <div className="nx-template-settings-grid">
      <label><span>Nom du praticien (gauche)</span><input maxLength={160} placeholder="Dr Nom Prénom" value={template.headerName} onChange={event => update("headerName", event.target.value)}/></label>
      <label><span>Spécialité</span><input maxLength={160} placeholder="Médecine Générale" value={template.headerSpecialty} onChange={event => update("headerSpecialty", event.target.value)}/></label>
      <label><span>Téléphone</span><input maxLength={80} placeholder="0522 000 000" value={template.headerPhone} onChange={event => update("headerPhone", event.target.value)}/></label>
      <label><span>E-mail</span><input type="email" maxLength={160} placeholder="adresse@exemple.dz" value={template.headerEmail} onChange={event => update("headerEmail", event.target.value)}/></label>
      <label dir="rtl"><span>اسم ولقب الطبيب (يمين)</span><input dir="rtl" maxLength={160} placeholder="اسم ولقب الدكتور" value={template.headerNameAr} onChange={event => update("headerNameAr", event.target.value)}/></label>
      <label dir="rtl"><span>التخصص</span><input dir="rtl" maxLength={160} placeholder="تخصص الطب العام" value={template.headerSpecialtyAr} onChange={event => update("headerSpecialtyAr", event.target.value)}/></label>
      <label dir="rtl"><span>الهاتف</span><input dir="rtl" maxLength={80} placeholder="الهاتف : 000 000 0522" value={template.headerPhoneAr} onChange={event => update("headerPhoneAr", event.target.value)}/></label>
      <label dir="rtl"><span>البريد الإلكتروني</span><input dir="rtl" maxLength={160} placeholder="Adresse mail@gmail.com" value={template.headerEmailAr} onChange={event => update("headerEmailAr", event.target.value)}/></label>
      <label><span>Titre du document</span><input maxLength={120} value={template.title} onChange={event => update("title", event.target.value)}/></label>
      <label className="nx-template-footer-field"><span>Pied de page (adresse, ville, BP, coordonnées)</span><textarea rows={2} maxLength={500} value={template.footer} onChange={event => update("footer", event.target.value)}/></label>
    </div>
    <label><span>Emblème central et filigrane · PNG, JPEG ou WebP · 5 Mo max</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={event => { void chooseImage(event); }}/></label>
    <div className="nx-watermark-settings"><small>{busy ? "Préparation de l’image…" : "L’image choisie apparaît en petit dans l’en-tête et en filigrane pâle au centre."}</small><div>{template.watermarkImage ? <><img src={template.watermarkImage} alt="Aperçu de l’emblème et du filigrane"/><button type="button" className="nx-secondary" onClick={restoreDefaultImage}><Trash2 size={14}/>Restaurer l’emblème standard</button></> : <p>Emblème médical standard actif. Une image personnalisée remplacera l’emblème et le filigrane.</p>}</div></div>

    <section className="nx-template-live-preview" aria-label="Aperçu en temps réel du modèle d’ordonnance">
      <div className="nx-panel-title"><div><span className="nx-eyebrow">APERÇU EN DIRECT</span><h3>Rendu du modèle</h3></div></div>
      <p className="nx-empty-note">Aperçu indicatif avec contenu fictif. Les modifications ci-dessus s’affichent ici immédiatement; aucun patient ni ordonnance n’est créé.</p>
      <div className="nx-prescription-preview nx-template-settings-preview">
        <div className="nx-prescription-paper">
          <img className="nx-prescription-paper-watermark" src={image} alt=""/>
          <header className="nx-prescription-paper-header">
            <section><strong>{practitionerName}</strong>{template.headerSpecialty && <p>{template.headerSpecialty}</p>}{(template.headerPhone || organization.phone) && <p>Tél : {template.headerPhone || organization.phone}</p>}{template.headerEmail && <p>{template.headerEmail}</p>}</section>
            <img className="nx-prescription-paper-logo" src={image} alt="Emblème médical"/>
            <section className="nx-prescription-paper-arabic" lang="ar" dir="rtl">{template.headerNameAr && <strong>{template.headerNameAr}</strong>}{template.headerSpecialtyAr && <p>{template.headerSpecialtyAr}</p>}{template.headerPhoneAr && <p>{template.headerPhoneAr}</p>}{template.headerEmailAr && <p>{template.headerEmailAr}</p>}</section>
          </header>
          <div className="nx-prescription-paper-meta"><p><strong>Le :</strong><span>{new Intl.DateTimeFormat("fr-DZ", { dateStyle: "medium" }).format(new Date())}</span></p><p><strong>Nom / Prénom :</strong><span>Aperçu patient</span></p><p><strong>Âge :</strong><span>—</span></p></div>
          <h3>{template.title || "Ordonnance Médicale"}</h3>
          <ol><li><strong>Médicament exemple</strong><span>Posologie · voie · fréquence · durée</span><small>Instructions de démonstration</small></li><li><strong>Un second médicament apparaîtra ici</strong><span>Posologie saisie par le prescripteur</span></li></ol>
          <p className="nx-prescription-paper-note">Note générale d’exemple</p>
          <div className="nx-prescription-paper-signature">Signature et cachet : __________________________</div>
          <footer>{footer}</footer>
        </div>
      </div>
    </section>
  </section>;
}
