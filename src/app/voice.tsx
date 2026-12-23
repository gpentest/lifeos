import type { Voice } from 'expo-speech';
import { Volume2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { guard } from '../../modules/lifeos-guard';

import { useLive } from '@/db/live';
import { samplePhrase, STYLES, type VoiceSettings, type VoiceStyle } from '@/domain/voice';
import { frenchVoices, loadVoice, saveVoice, speak, useGuardStatus } from '@/services/assistantServices';
import { Button, Card, Choices, Field, Header, IconButton, List, RadioRow, Row, Screen, SectionTitle, T, Toggle } from '@/ui/components';
import { space, useTheme } from '@/ui/theme';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const RATES = [{ value: 0.8, label: 'Lente' }, { value: 1, label: 'Normale' }, { value: 1.2, label: 'Rapide' }] as const;
const PITCHES = [{ value: 0.85, label: 'Grave' }, { value: 1, label: 'Naturelle' }, { value: 1.15, label: 'Aiguë' }] as const;
const VOLUMES = [{ value: 0.4, label: 'Faible' }, { value: 0.7, label: 'Moyen' }, { value: 1, label: 'Fort' }] as const;

export default function VoiceScreen() {
  const saved = useLive(['local_kv'], loadVoice);
  if (!saved) return <Screen>{null}</Screen>;
  return <VoiceForm initial={saved} />;
}

function VoiceForm({ initial }: { initial: VoiceSettings }) {
  const { c } = useTheme();
  const [s, setS] = useState(initial);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const status = useGuardStatus();

  useEffect(() => {
    void frenchVoices().then(setVoices).catch(() => setVoices([]));
  }, []);

  const update = (changes: Partial<VoiceSettings>) => {
    const next = { ...s, ...changes };
    setS(next);
    void saveVoice(next);
  };

  return (
    <Screen>
      <Header title="Voix et sons" />
      <Card>
        <Toggle label="Rappels à voix haute" hint="L’assistant annonce tes événements et tes habitudes" value={s.enabled} onChange={(enabled) => update({ enabled })} />
        <Button icon={Volume2} label="Écouter un exemple" onPress={() => speak(samplePhrase(s.style), s)} />
      </Card>

      {s.enabled && !guard ? (
        <Card style={{ borderColor: c.warning }}>
          <T size="sm">
            Dans cette version, la voix parle seulement quand LIFEOS est ouvert à l’écran. Pour l’entendre app fermée, il faut l’application Android installée. Sinon, tu reçois la notification sonore.
          </T>
        </Card>
      ) : null}
      {s.enabled && status && !status.exactAlarms ? (
        <Card style={{ borderColor: c.warning }}>
          <T size="sm">Pour parler à l’heure exacte quand l’app est fermée, Android demande l’autorisation « Alarmes et rappels ».</T>
          <Button small label="Autoriser" onPress={() => void guard?.openSettings('exactAlarms')} />
        </Card>
      ) : null}
      {status?.lastError ? (
        <T size="xs" color={c.warning}>
          Dernière erreur du téléphone : {status.lastError}
        </T>
      ) : null}

      <SectionTitle>Style</SectionTitle>
      <List>
        {(Object.keys(STYLES) as VoiceStyle[]).map((k) => (
          <RadioRow
            key={k}
            title={STYLES[k].label}
            subtitle={STYLES[k].hint}
            selected={s.style === k}
            onSelect={() => update({ style: k })}
            right={<IconButton icon={Volume2} label={`Écouter le style ${STYLES[k].label}`} color={c.assistant} onPress={() => speak(samplePhrase(k), s)} />}
          />
        ))}
      </List>

      <SectionTitle>Voix française</SectionTitle>
      <List>
        <VoiceRow label="Voix par défaut du téléphone" selected={s.voice === null} onSelect={() => update({ voice: null })} onListen={() => speak(samplePhrase(s.style), { ...s, voice: null })} />
        {voices?.map((v, i) => (
          <VoiceRow
            key={v.identifier}
            label={`Voix ${i + 1} · ${v.language}${v.quality === 'Enhanced' ? ' · haute qualité' : ''}`}
            selected={s.voice === v.identifier}
            onSelect={() => update({ voice: v.identifier })}
            onListen={() => speak(samplePhrase(s.style), { ...s, voice: v.identifier })}
          />
        ))}
      </List>
        {voices && !voices.length ? (
          <T size="sm" muted>
            Aucune autre voix française trouvée. Tu peux en télécharger dans les réglages du téléphone, à la rubrique « Synthèse vocale ».
          </T>
        ) : null}

      <SectionTitle>Vitesse</SectionTitle>
      <Choices options={RATES} value={s.rate} onChange={(rate) => update({ rate })} />
      <SectionTitle>Hauteur</SectionTitle>
      <Choices options={PITCHES} value={s.pitch} onChange={(pitch) => update({ pitch })} />
      <SectionTitle>Volume</SectionTitle>
      <Choices options={VOLUMES} value={s.volume} onChange={(volume) => update({ volume })} />
      {guard ? (
        <T size="xs" muted>
          Ce niveau s’ajoute au volume « Alarme » du téléphone.
        </T>
      ) : null}

      <SectionTitle>Quand parler</SectionTitle>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="À partir de" value={from} onChangeText={(v) => { setFrom(v); if (HM.test(v)) update({ from: v }); }} error={HM.test(from) ? null : 'Format 07:00'} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Jusqu’à" value={to} onChangeText={(v) => { setTo(v); if (HM.test(v)) update({ to: v }); }} error={HM.test(to) ? null : 'Format 23:00'} keyboardType="numbers-and-punctuation" />
          </View>
        </Row>
        <Toggle label="Annoncer le réveil" value={s.wake} onChange={(wake) => update({ wake })} />
        <Toggle label="Préparer le coucher" hint="30 min avant, 10 min avant, puis à l’heure du coucher" value={s.bedtime} onChange={(bedtime) => update({ bedtime })} />
        <Toggle label="Répéter chaque annonce" value={s.repeat === 2} onChange={(v) => update({ repeat: v ? 2 : 1 })} />
        {guard ? <Toggle label="Parler même en mode silencieux" value={s.speakWhenSilent} onChange={(speakWhenSilent) => update({ speakWhenSilent })} /> : null}
        <T size="xs" muted>
          Les heures de réveil et de coucher se règlent dans Profil.
        </T>
      </Card>

      <SectionTitle>Son des notifications</SectionTitle>
      <Card style={{ gap: space.sm }}>
        <T size="sm" muted>
          Le son et la vibration se choisissent pour chaque événement, dans la partie « Rappels ». Dans l’application installée, tu peux aussi changer la sonnerie dans les réglages Android de LIFEOS, à la rubrique « Notifications ».
        </T>
      </Card>
    </Screen>
  );
}

function VoiceRow({ label, selected, onSelect, onListen }: { label: string; selected: boolean; onSelect: () => void; onListen: () => void }) {
  const { c } = useTheme();
  return <RadioRow title={label} selected={selected} onSelect={onSelect} right={<IconButton icon={Volume2} label={`Écouter : ${label}`} color={c.assistant} onPress={onListen} />} />;
}
