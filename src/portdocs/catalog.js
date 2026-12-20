// the documents of each country: key, file name, title, IMO FAL form number
const DOCS = {
  cn: [
    { key: 'entry', file: '国际航行船舶进口岸申请书_Entry-application', title: '国际航行船舶进口岸申请书', en: 'Application for entry into port (MSA)' },
    { key: 'gd', file: '总申报单_General-Declaration_FAL1', title: '总申报单', en: 'General Declaration', fal: 1 },
    { key: 'cargo', file: '货物申报单_Cargo-Declaration_FAL2', title: '货物申报单', en: 'Cargo Declaration', fal: 2 },
    { key: 'stores', file: '船用物品申报单_Ships-Stores-Declaration_FAL3', title: '船用物品申报单', en: "Ship's Stores Declaration", fal: 3 },
    { key: 'effects', file: '船员物品申报单_Crews-Effects-Declaration_FAL4', title: '船员物品申报单', en: "Crew's Effects Declaration", fal: 4 },
    { key: 'crew', file: '船员名单_Crew-List_FAL5', title: '船员名单', en: 'Crew List', fal: 5 },
  ],
  ru: [
    { key: 'gd', file: 'Генеральная-декларация_General-Declaration_FAL1', title: 'ГЕНЕРАЛЬНАЯ (ОБЩАЯ) ДЕКЛАРАЦИЯ', en: 'General Declaration', fal: 1 },
    { key: 'cargo', file: 'Декларация-о-грузе_Cargo-Declaration_FAL2', title: 'ДЕКЛАРАЦИЯ О ГРУЗЕ', en: 'Cargo Declaration', fal: 2 },
    { key: 'stores', file: 'Декларация-о-судовых-запасах_Ships-Stores_FAL3', title: 'ДЕКЛАРАЦИЯ О СУДОВЫХ ЗАПАСАХ', en: "Ship's Stores Declaration", fal: 3 },
    { key: 'effects', file: 'Декларация-о-личных-вещах-экипажа_Crews-Effects_FAL4', title: 'ДЕКЛАРАЦИЯ О ЛИЧНЫХ ВЕЩАХ ЭКИПАЖА', en: "Crew's Effects Declaration", fal: 4 },
    { key: 'crew', file: 'Судовая-роль_Crew-List_FAL5', title: 'СУДОВАЯ РОЛЬ', en: 'Crew List', fal: 5 },
  ],
};

// blank forms copied from docs/ when "reference forms" is ticked: the country's folder plus these international ones
const REFERENCE = {
  cn: ['3-china'],
  ru: ['2-russia'],
  both: ['1-international-IMO-FAL/Maritime-Declaration-of-Health', '1-international-IMO-FAL/Waste-notification', '1-international-IMO-FAL/FAL7_', '1-international-IMO-FAL/FAL6_'],
};

module.exports = { DOCS, REFERENCE };
