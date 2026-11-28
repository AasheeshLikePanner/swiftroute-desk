export interface VoiceClip {
  id: string;
  riderId: string;
  label: string;
  audio: string;
  transcript: string;
  lang: 'hi' | 'hinglish' | 'en';
}

export const VOICE_CLIPS: VoiceClip[] = [
  {
    id: 'ravi',
    riderId: 'R06',
    label: 'Ravi: traffic delay (Hinglish)',
    audio: '/audio/ravi.m4a',
    transcript: 'Traffic bahut hai, Malviya Nagar wale 1 ghanta late.',
    lang: 'hinglish',
  },
  {
    id: 'imran',
    riderId: 'R07',
    label: 'Imran: bike puncture (Hindi)',
    audio: '/audio/imran.m4a',
    transcript: 'Bike puncture ho gayi, Vaishali Nagar mein do ghante late.',
    lang: 'hinglish',
  },
  {
    id: 'sara',
    riderId: 'R08',
    label: 'Sara: customer not answering (English)',
    audio: '/audio/sara.m4a',
    transcript: 'Customer not answering in Raja Park, phone switched off.',
    lang: 'en',
  },
];
