export interface AccentInfo {
  label: string;
  ttsPhrase: string;
  browserLangs: string[];
}

const COUNTRY_ADJECTIVE: Record<string, string> = {
  Malawi: 'Malawian', Nigeria: 'Nigerian', Ghana: 'Ghanaian', Kenya: 'Kenyan',
  'South Africa': 'South African', Uganda: 'Ugandan', Tanzania: 'Tanzanian',
  Zimbabwe: 'Zimbabwean', Zambia: 'Zambian', Ethiopia: 'Ethiopian', Rwanda: 'Rwandan',
  Cameroon: 'Cameroonian', 'Sierra Leone': 'Sierra Leonean', Liberia: 'Liberian',
  Namibia: 'Namibian', Botswana: 'Botswana', Gambia: 'Gambian', Lesotho: 'Basotho',
  Eswatini: 'Swazi', Mozambique: 'Mozambican', Sudan: 'Sudanese', 'South Sudan': 'South Sudanese',
};

const SOUTHERN = ['Malawi', 'Zambia', 'Zimbabwe', 'Botswana', 'Namibia', 'Lesotho', 'Eswatini', 'Mozambique', 'South Africa', 'Angola', 'Madagascar'];
const EAST = ['Kenya', 'Uganda', 'Tanzania', 'Rwanda', 'Burundi', 'Ethiopia', 'South Sudan', 'Sudan', 'Comoros'];
const WEST = ['Nigeria', 'Ghana', 'Sierra Leone', 'Liberia', 'Gambia', 'Cameroon', 'Benin', 'Togo', 'Senegal', 'Guinea', 'Mali', 'Niger', 'Burkina Faso', "Cote d'Ivoire"];

const COUNTRY_LANGS: Record<string, string[]> = {
  Nigeria: ['en-NG'], Kenya: ['en-KE'], 'South Africa': ['en-ZA'], Ghana: ['en-GH'], Tanzania: ['en-TZ'],
};

export function getAccent(country?: string | null): AccentInfo {
  const name = (country ?? '').trim();
  const adj = COUNTRY_ADJECTIVE[name];
  const langs =
    COUNTRY_LANGS[name] ??
    (SOUTHERN.includes(name) ? ['en-ZA'] : EAST.includes(name) ? ['en-KE', 'en-TZ'] : WEST.includes(name) ? ['en-NG', 'en-GH'] : []);
  const browserLangs = [...langs, 'en-NG', 'en-ZA', 'en-KE', 'en-GH', 'en-TZ'];
  if (adj) {
    return { label: `${adj} English`, ttsPhrase: `a natural, gentle ${adj} English accent`, browserLangs };
  }
  const region = SOUTHERN.includes(name) ? 'Southern' : EAST.includes(name) ? 'East' : WEST.includes(name) ? 'West' : '';
  return {
    label: region ? `${region} African English` : 'African English',
    ttsPhrase: `a natural, gentle ${region ? region + ' ' : ''}African English accent`,
    browserLangs,
  };
}
