import { useState } from 'react';
import { LuArrowLeft, LuSun, LuMoon, LuMonitor, LuPlus, LuTrash2 } from 'react-icons/lu';
import { settings } from '../services';
import { NumberField, useSettings, useUi } from '../components/common';
import type { PrinterProfile } from '../../core/printers/profiles';
import { sanitizeProfile } from '../../core/printers/profiles';
import { uid } from '../../core/project/model';

export function SettingsScreen({ navigate }: { navigate: (h: string) => void }) {
  const s = useSettings();
  const ui = useUi();
  const [editId, setEditId] = useState(s.activePrinterId);
  const printer = s.printers.find((p) => p.id === editId) ?? s.printers[0];

  const updatePrinter = (patch: Partial<PrinterProfile>) => {
    settings.update({ printers: s.printers.map((p) => (p.id === printer.id ? sanitizeProfile({ ...p, ...patch }, p) : p)) });
  };
  const addPrinter = async () => {
    const name = await ui.prompt({ title: 'Nouvelle imprimante', defaultValue: 'Mon imprimante', confirmLabel: 'Ajouter' });
    if (!name) return;
    const p = sanitizeProfile({ ...printer, id: uid(), name, builtin: false });
    settings.update({ printers: [...s.printers, p], activePrinterId: p.id });
    setEditId(p.id);
  };
  const removePrinter = async () => {
    if (printer.builtin) return;
    const ok = await ui.confirm({ title: 'Supprimer ce profil ?', message: `Le profil « ${printer.name} » sera supprimé. Tes projets ne sont pas concernés.`, confirmLabel: 'Supprimer', danger: true });
    if (!ok) return;
    const rest = s.printers.filter((p) => p.id !== printer.id);
    settings.update({ printers: rest, activePrinterId: s.activePrinterId === printer.id ? rest[0].id : s.activePrinterId });
    setEditId(rest[0].id);
  };

  return (
    <div className="page settings">
      <header className="page-header">
        <button type="button" className="btn ghost" onClick={() => navigate('#/')}><LuArrowLeft size={18} /> Accueil</button>
        <h1>Paramètres</h1>
      </header>

      <section className="panel-card">
        <h2 className="section-title">Apparence</h2>
        <div className="seg" role="radiogroup" aria-label="Thème">
          {([['light', 'Clair', LuSun], ['dark', 'Sombre', LuMoon], ['system', 'Système', LuMonitor]] as const).map(([v, label, Icon]) => (
            <button key={v} type="button" role="radio" aria-checked={s.theme === v} className={s.theme === v ? 'active' : ''} onClick={() => settings.update({ theme: v })}>
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>
        <label className="range-field">
          <span>Taille du texte : {Math.round(s.textScale * 100)} %</span>
          <input type="range" min={0.85} max={1.5} step={0.05} value={s.textScale} onChange={(e) => settings.update({ textScale: Number(e.target.value) })} />
        </label>
        <label className="check"><input type="checkbox" checked={s.reducedMotion} onChange={(e) => settings.update({ reducedMotion: e.target.checked })} /> Réduire les animations</label>
      </section>

      <section className="panel-card">
        <h2 className="section-title">Apprentissage</h2>
        <div className="seg" role="radiogroup" aria-label="Niveau">
          {([['debutant', 'Débutant'], ['intermediaire', 'Intermédiaire'], ['avance', 'Avancé']] as const).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={s.level === v} className={s.level === v ? 'active' : ''} onClick={() => settings.update({ level: v })}>{label}</button>
          ))}
        </div>
        <p className="muted small">Le niveau change les outils et réglages affichés. Il ne supprime jamais de données : un objet créé en niveau avancé reste intact en niveau débutant.</p>
        <label className="check"><input type="checkbox" checked={s.autoExplain} onChange={(e) => settings.update({ autoExplain: e.target.checked })} /> Explications automatiques au survol des outils</label>
        <label className="check"><input type="checkbox" checked={s.helpOpen} onChange={(e) => settings.update({ helpOpen: e.target.checked })} /> Afficher le panneau pédagogique dans l’éditeur</label>
      </section>

      <section className="panel-card">
        <h2 className="section-title">Espace de travail</h2>
        <div className="field-grid">
          <NumberField label="Pas de déplacement" unit="mm" value={s.gridStep} min={0.01} max={50} step={0.5} onCommit={(v) => settings.update({ gridStep: v })} />
          <NumberField label="Pas de rotation" unit="°" value={s.rotationStep} min={0.1} max={90} step={5} onCommit={(v) => settings.update({ rotationStep: v })} />
        </div>
        <label className="check"><input type="checkbox" checked={s.snap} onChange={(e) => settings.update({ snap: e.target.checked })} /> Magnétisme de la grille</label>
        <label className="check"><input type="checkbox" checked={s.showGrid} onChange={(e) => settings.update({ showGrid: e.target.checked })} /> Afficher la grille</label>
        <label className="check"><input type="checkbox" checked={s.showAxes} onChange={(e) => settings.update({ showAxes: e.target.checked })} /> Afficher les axes X, Y, Z</label>
        <label className="check"><input type="checkbox" checked={s.showDimensions} onChange={(e) => settings.update({ showDimensions: e.target.checked })} /> Afficher les cotes de l’objet sélectionné</label>
      </section>

      <section className="panel-card">
        <h2 className="section-title">Imprimante</h2>
        <div className="printer-row">
          <label className="text-field">
            <span>Profil à modifier</span>
            <select value={printer.id} onChange={(e) => setEditId(e.target.value)}>
              {s.printers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === s.activePrinterId ? ' (active)' : ''}</option>)}
            </select>
          </label>
          {printer.id !== s.activePrinterId && <button type="button" className="btn primary" onClick={() => settings.update({ activePrinterId: printer.id })}>Utiliser cette imprimante</button>}
          <button type="button" className="btn" onClick={addPrinter}><LuPlus size={16} /> Ajouter un profil</button>
          {!printer.builtin && <button type="button" className="btn danger" onClick={removePrinter}><LuTrash2 size={16} /> Supprimer</button>}
        </div>
        <label className="text-field">
          <span>Nom</span>
          <input className="text-input" value={printer.name} onChange={(e) => updatePrinter({ name: e.target.value })} />
        </label>
        <div className="field-grid">
          <NumberField label="Plateau X" unit="mm" value={printer.bedX} min={20} max={2000} onCommit={(v) => updatePrinter({ bedX: v })} />
          <NumberField label="Plateau Y" unit="mm" value={printer.bedY} min={20} max={2000} onCommit={(v) => updatePrinter({ bedY: v })} />
          <NumberField label="Hauteur max (Z)" unit="mm" value={printer.maxZ} min={20} max={2000} onCommit={(v) => updatePrinter({ maxZ: v })} />
          <NumberField label="Diamètre de buse" unit="mm" value={printer.nozzle} min={0.1} max={2} step={0.1} onCommit={(v) => updatePrinter({ nozzle: v })} />
          <NumberField label="Hauteur de couche" unit="mm" value={printer.layerHeight} min={0.04} max={1.2} step={0.04} onCommit={(v) => updatePrinter({ layerHeight: v })} />
          <NumberField label="Jeu d'assemblage" unit="mm" value={printer.clearance} min={0} max={2} step={0.05} onCommit={(v) => updatePrinter({ clearance: v })} />
          <NumberField label="Marge du plateau" unit="mm" value={printer.margin} min={0} max={50} onCommit={(v) => updatePrinter({ margin: v })} />
        </div>
        <label className="text-field">
          <span>Matériau</span>
          <select value={printer.material} onChange={(e) => updatePrinter({ material: e.target.value })}>
            {['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'Autre'].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <p className="muted small">Valeurs indicatives. Le plateau virtuel s’adapte immédiatement à l’imprimante active. Les vérifications d’imprimabilité (phase 4) utiliseront ces réglages.</p>
      </section>

      <section className="panel-card">
        <h2 className="section-title">À propos</h2>
        <p className="small">FormaLab 3D — version {__APP_VERSION__}. Gratuit, sans compte, fonctionne hors connexion une fois installé. Tes données restent dans ce navigateur.</p>
      </section>
    </div>
  );
}

declare const __APP_VERSION__: string;
