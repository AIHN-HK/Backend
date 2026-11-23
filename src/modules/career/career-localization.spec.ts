import { readCareerDataset } from '../../../scripts/import-career-data';
import {
  localizeCareer,
  localizedCareerFilters,
  matchesLocalizedCareer,
} from './career-localization';

const { careers } = readCareerDataset();

it('localizes the first page without changing source records and keeps original text for reference', () => {
  for (const source of careers.slice(0, 12)) {
    expect(localizeCareer(source)).toMatchObject({
      id: source.id,
      originalTitle: source.title,
      originalDescription: source.description,
      sourceUrl: source.sourceUrl,
      descriptionLanguage: 'vi',
    });
    expect(localizeCareer(source).title).not.toBe(source.title);
  }
});

it('finds localized titles with or without Vietnamese accents and preserves source constraints', () => {
  const software = careers.find((career) => career.id === '15-1252.00')!;
  for (const keyword of ['lập trình viên', 'lap trinh vien']) {
    expect(matchesLocalizedCareer(software, keyword)).toBe(true);
    expect(localizedCareerFilters(keyword)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: software.id,
          title: software.title,
          description: software.description,
        }),
      ]),
    );
  }
});

it('labels original English and keeps administrator content intact', () => {
  const source = careers[12];
  expect(localizeCareer(source)).toMatchObject({ descriptionLanguage: 'en' });
  expect(localizeCareer(source).description).toContain(
    'Mô tả gốc bằng tiếng Anh:',
  );
  const edited = {
    ...careers[0],
    description: 'Mô tả biên tập bởi quản trị viên.',
  };
  expect(localizeCareer(edited)).toBe(edited);
  expect(matchesLocalizedCareer(edited, 'giám đốc')).toBe(false);
});
