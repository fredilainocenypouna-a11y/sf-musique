import React, { useState, useEffect } from 'react';
import { AlarmItem, Playlist } from '../types';
import { getAlarms, saveAlarms } from '../services/alarm';
import { usePlayer } from '../context/PlayerContext';
import { useLang, t } from '../i18n';
import { X, Bell, Plus, Trash2, Clock, AlertTriangle, Radio, Music } from 'lucide-react';

interface AlarmModalProps {
  playlists: Playlist[];
  onClose: () => void;
}

export const AlarmModal: React.FC<AlarmModalProps> = ({ playlists, onClose }) => {
  const lang = useLang();
  const [alarms, setAlarms] = useState<AlarmItem[]>(getAlarms());
  const [showAddForm, setShowAddForm] = useState(false);
  const [time, setTime] = useState('07:30');
  const [label, setLabel] = useState('Réveil Matin');
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5]); // Lun-Ven
  const [sourceType, setSourceType] = useState<'playlist' | 'radio'>('radio');
  const [targetId, setTargetId] = useState('fip');
  const [targetName, setTargetName] = useState('FIP Radio');
  const [fadeIn, setFadeIn] = useState(60); // 60 secondes

  useEffect(() => {
    setAlarms(getAlarms());
  }, []);

  const handleToggleAlarm = (id: string) => {
    const updated = alarms.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
    setAlarms(updated);
    saveAlarms(updated);
  };

  const handleDeleteAlarm = (id: string) => {
    const updated = alarms.filter((a) => a.id !== id);
    setAlarms(updated);
    saveAlarms(updated);
  };

  const handleAddAlarm = (e: React.FormEvent) => {
    e.preventDefault();
    const newAlarm: AlarmItem = {
      id: `alarm_${Date.now()}`,
      label: label.trim() || 'Réveil musical',
      time,
      days: selectedDays,
      enabled: true,
      type: sourceType,
      targetId,
      targetName,
      fadeInDurationSeconds: fadeIn,
    };
    const updated = [...alarms, newAlarm];
    setAlarms(updated);
    saveAlarms(updated);
    setShowAddForm(false);
  };

  const toggleDay = (day: number) => {
    if (selectedDays.includes(day)) {
      setSelectedDays(selectedDays.filter((d) => d !== day));
    } else {
      setSelectedDays([...selectedDays, day].sort());
    }
  };

  const dayLabels = [
    t("Dim"),
    t("Lun"),
    t("Mar"),
    t("Mer"),
    t("Jeu"),
    t("Ven"),
    t("Sam"),
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/15 text-amber-400">
              <Bell className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Réveil musical (Module L)")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("Réveil en douceur avec montée progressive du volume")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Rappel condition d'exécution Windows */}
        <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-200 flex items-center gap-2.5 shrink-0">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          <span>
            {t("Pour que le réveil sonne à l'heure, l'application doit être ouverte ou lancée au démarrage de Windows.")}
          </span>
        </div>

        {/* Liste des réveils programmés */}
        <div className="flex-1 overflow-y-auto py-4 space-y-3">
          {alarms.map((alarm) => (
            <div
              key={alarm.id}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-slate-800 flex items-center justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                    {alarm.time}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">({alarm.label})</span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
                  <span>{alarm.targetName}</span>
                  <span>·</span>
                  <span>{t("Fondu {s}s", { s: alarm.fadeInDurationSeconds })}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => handleToggleAlarm(alarm.id)}
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                    alarm.enabled ? 'bg-sf-accent' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      alarm.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
                <button
                  onClick={() => handleDeleteAlarm(alarm.id)}
                  className="p-1.5 text-rose-400 hover:text-rose-300 rounded hover:bg-rose-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {/* Formulaire d'ajout */}
          {showAddForm ? (
            <form onSubmit={handleAddAlarm} className="bg-slate-50 dark:bg-sf-bg border border-sf-accent rounded-2xl p-4 space-y-4 animate-in fade-in text-sm">
              <h3 className="font-bold text-white">{t("Nouveau réveil")}</h3>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">{t("Heure")}</label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">{t("Libellé")}</label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Jours de réveil */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">{t("Jours de la semaine")}</label>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <button
                      type="button"
                      key={d}
                      onClick={() => toggleDay(d)}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg ${
                        selectedDays.includes(d) ? 'bg-sf-accent text-white' : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {dayLabels[d]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Source : Radio ou Playlist */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">{t("Type de source")}</label>
                  <select
                    value={sourceType}
                    onChange={(e) => {
                      const st = e.target.value as 'playlist' | 'radio';
                      setSourceType(st);
                      if (st === 'radio') {
                        setTargetId('fip');
                        setTargetName('FIP Radio');
                      } else if (playlists.length > 0) {
                        setTargetId(playlists[0].id);
                        setTargetName(playlists[0].name);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  >
                    <option value="radio">{t("Radio en direct")}</option>
                    <option value="playlist">{t("Playlist locale")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">{t("Montée du volume")}</label>
                  <select
                    value={fadeIn}
                    onChange={(e) => setFadeIn(parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-sf-sunken border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  >
                    <option value="30">{t("30 secondes")}</option>
                    <option value="60">{t("1 minute")}</option>
                    <option value="120">{t("2 minutes")}</option>
                    <option value="300">{t("5 minutes")}</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  {t("Annuler")}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold bg-sf-accent hover:bg-sf-accent-deep text-white rounded-xl"
                >
                  {t("Créer le réveil")}
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setShowAddForm(true)}
              className="w-full py-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-sf-accent text-slate-400 hover:text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {t("Ajouter un horaire de réveil")}
            </button>
          )}
        </div>

        {/* Pied */}
        <div className="pt-3 border-t border-slate-200 dark:border-sf-border flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-sf-accent hover:bg-sf-accent-deep text-white font-semibold text-sm transition-colors"
          >
            {t("Fermer")}
          </button>
        </div>
      </div>
    </div>
  );
};
