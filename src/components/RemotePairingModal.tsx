import React, { useState, useEffect } from 'react';
import {
  getRemoteSettings,
  saveRemoteSettings,
  getPairedDevices,
  revokeDevice,
  RemoteSettings,
} from '../services/remoteControl';
import { RemoteDevice } from '../types';
import { useLang, t } from '../i18n';
import { X, Smartphone, QrCode, Shield, Trash2, CheckCircle2, RefreshCw } from 'lucide-react';

interface RemotePairingModalProps {
  onClose: () => void;
  onOpenRemoteView?: () => void;
}

export const RemotePairingModal: React.FC<RemotePairingModalProps> = ({ onClose, onOpenRemoteView }) => {
  const lang = useLang();
  const [settings, setSettings] = useState<RemoteSettings>(getRemoteSettings());
  const [devices, setDevices] = useState<RemoteDevice[]>(getPairedDevices());

  useEffect(() => {
    setSettings(getRemoteSettings());
    setDevices(getPairedDevices());
  }, []);

  const handleToggle = (enabled: boolean) => {
    const updated = saveRemoteSettings({ enabled });
    setSettings(updated);
  };

  const handleRevoke = (id: string) => {
    revokeDevice(id);
    setDevices(getPairedDevices());
  };

  // URL de la télécommande
  const remoteUrl = typeof window !== 'undefined'
    ? `${window.location.origin}?view=remote`
    : 'http://localhost:3000?view=remote';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-sf-sunken border border-slate-200 dark:border-sf-border rounded-3xl p-6 max-w-lg w-full shadow-2xl text-slate-900 dark:text-sf-text animate-in fade-in">
        {/* En-tête */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-sf-border">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sf-accent/15 text-sf-accent-2">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {t("Télécommande sur smartphone")}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("Pilotez SF Musique depuis votre téléphone sur le même réseau Wi-Fi")}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interrupteur Activation */}
        <div className="py-4 border-b border-slate-200 dark:border-sf-border flex items-center justify-between">
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white block">
              {t("Activer la télécommande")}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("Désactivée par défaut pour préserver vos ressources")}
            </span>
          </div>
          <button
            onClick={() => handleToggle(!settings.enabled)}
            className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${
              settings.enabled ? 'bg-sf-accent' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <div
              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                settings.enabled ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {settings.enabled ? (
          <div className="py-4 space-y-4">
            {/* Code PIN & Instructions */}
            <div className="bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-sf-border rounded-2xl p-4 text-center">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1">
                {t("Code de jumelage (PIN)")}
              </span>
              <div className="text-4xl font-extrabold font-mono tracking-widest text-sf-accent dark:text-sf-accent-2">
                {settings.pairingPin}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {t("Ce code expire toutes les 10 minutes pour votre sécurité.")}
              </p>
            </div>

            {/* QR Code vectoriel pur et Lien direct */}
            <div className="flex flex-col sm:flex-row items-center gap-4 bg-white/5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="w-24 h-24 bg-white p-2 rounded-xl flex items-center justify-center shrink-0 shadow-md">
                {/* Représentation QR vectorielle stylée */}
                <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900 fill-current">
                  <path d="M10 10h30v30H10V10zm6 6v18h18V16H16zm3-3h12v12H19V13zm41-3h30v30H60V10zm6 6v18h18V16H66zm3-3h12v12H69V13zM10 60h30v30H10V60zm6 6v18h18V66H16zm3-3h12v12H19V63zm45-3h6v6h-6zm12 0h6v6h-6zm12 0h6v6h-6zm-24 12h6v6h-6zm12 0h6v6h-6zm12 0h6v6h-6zm-24 12h6v6h-6zm12 0h6v6h-6zm12 0h6v6h-6z" />
                </svg>
              </div>
              <div className="text-xs space-y-1 text-center sm:text-left">
                <span className="font-bold text-slate-900 dark:text-white block">
                  {t("Scanner ou ouvrir depuis le smartphone")}
                </span>
                <span className="text-slate-400 block font-mono text-[11px] break-all">
                  {remoteUrl}
                </span>
                {onOpenRemoteView && (
                  <button
                    onClick={onOpenRemoteView}
                    className="mt-2 text-xs font-semibold text-sf-accent-2 hover:underline"
                  >
                    {t("Tester la télécommande sur cet écran →")}
                  </button>
                )}
              </div>
            </div>

            {/* Appareils autorisés */}
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">
                {t("Appareils jumelés")} ({devices.length})
              </span>
              {devices.length > 0 ? (
                <div className="space-y-2 max-h-36 overflow-y-auto">
                  {devices.map((dev) => (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-sf-bg border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">{dev.name}</span>
                        <span className="text-slate-500 text-[10px]">
                          {t("Jumelé le {date}", { date: new Date(dev.pairedAt).toLocaleDateString() })}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRevoke(dev.id)}
                        className="p-1 text-rose-400 hover:text-rose-300 rounded hover:bg-rose-500/10 transition-colors"
                        title={t("Révoquer cet appareil")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-slate-500 bg-white/5 rounded-xl">
                  {t("Aucun appareil encore jumelé.")}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-slate-400">
            <Shield className="w-10 h-10 text-slate-500 mx-auto mb-2 opacity-50" />
            {t("Activez la télécommande ci-dessus pour générer un code de jumelage.")}
          </div>
        )}
      </div>
    </div>
  );
};
