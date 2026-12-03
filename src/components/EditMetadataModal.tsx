import React, { useState } from 'react';
import { X, Pencil } from 'lucide-react';
import { t } from '../i18n';
import { StoredLocalFile } from '../services/db';
import { updateLocalAudioFile } from '../services/db';

interface Props {
  file: StoredLocalFile;
  onClose: () => void;
  onSaved: () => void;
}

export const EditMetadataModal: React.FC<Props> = ({ file, onClose, onSaved }) => {
  const [title, setTitle] = useState(file.title || '');
  const [artist, setArtist] = useState(file.artist === 'Fichier local' ? '' : file.artist || '');
  const [album, setAlbum] = useState(file.album || '');
  const [year, setYear] = useState(file.year || '');
  const [genre, setGenre] = useState(file.genre || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const updated: StoredLocalFile = {
        ...file,
        title: title.trim(),
        artist: artist.trim() || 'Fichier local',
        album: album.trim() || undefined,
        year: year.trim() || undefined,
        genre: genre.trim() || undefined,
      };
      await updateLocalAudioFile(updated);
      onSaved();
      onClose();
    } catch (e) {
      console.warn('EditMetadata failed', e);
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, placeholder?: string, type = 'text') => (
    <div>
      <label className="block text-xs font-semibold text-slate-400 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-sf-text text-sm focus:outline-none focus:border-sf-accent"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-md w-full shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sf-accent/15 text-sf-accent-2">
              <Pencil className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t("Modifier les informations")}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t("Corrige le titre, l'artiste, l'album et l'année.")}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          {field(t("Titre"), title, setTitle, t("Titre du morceau"))}
          {field(t("Artiste"), artist, setArtist, t("Nom de l'artiste"))}
          {field(t("Album"), album, setAlbum, t("Nom de l'album"))}
          {field(t("Année"), year, setYear, '2024', 'number')}
          {field(t("Genre"), genre, setGenre, t("Genre musical"))}

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-slate-400 hover:text-white"
            >
              {t("Annuler")}
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="px-5 py-2 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {saving ? t("Enregistrement…") : t("Enregistrer")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
