import JSZip from 'jszip';

export interface SampleClassicMeta {
  id: string;
  title: string;
  author: string;
  year: number;
  level: string;
  readTime: string;
  filename: string;
  tagline: string;
}

interface SampleClassicDef extends SampleClassicMeta {
  description: string;
  chapters: Array<{
    title: string;
    paragraphs: string[];
  }>;
}

const CLASSICS: SampleClassicDef[] = [
  {
    id: 'tell-tale-heart',
    title: 'The Tell-Tale Heart',
    author: 'Edgar Allan Poe',
    year: 1843,
    level: 'B2–C1',
    readTime: '6 min',
    filename: 'the-tell-tale-heart-poe.epub',
    tagline: 'Psychological suspense & vivid verbs',
    description:
      'Edgar Allan Poe’s classic 1843 short story of obsession, guilt, and acute sensory perception—ideal for practicing atmospheric literary English.',
    chapters: [
      {
        title: 'I. The Pale Blue Eye',
        paragraphs: [
          'True! Nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad? The disease had sharpened my senses—not destroyed—not dulled them. Above all was the sense of hearing acute. I heard all things in the heaven and in the earth. How, then, am I mad? Hearken! And observe how healthily—how calmly I can tell you the whole story.',
          'It is impossible to say how first the idea entered my brain; but once conceived, it haunted me day and night. Object there was none. Passion there was none. I loved the old man. He had never wronged me. He had never given me insult. For his gold I had no desire. I think it was his eye! Yes, it was this! He had the eye of a vulture—a pale blue eye, with a film over it.',
          'Whenever it fell upon me, my blood ran cold; and so by degrees—very gradually—I made up my mind to solve the torment that shadowed my quiet rooms. You should have seen how wisely I proceeded—with what caution, with what foresight, with what careful dissimulation I went about my evenings.',
        ],
      },
      {
        title: 'II. The Eighth Night',
        paragraphs: [
          'And every night, about midnight, I turned the latch of his door and opened it—oh so gently! When I had made an opening sufficient for my head, I put in a dark lantern, all closed, that no light shone out, and then I moved it slowly—very, very slowly, so that I might not disturb the old man’s sleep.',
          'Upon the eighth night I was more than usually cautious in opening the door. A watch’s minute hand moves more quickly than did mine. Never before that night had I felt the extent of my own patience—of my sagacity. I could scarcely contain my feelings of triumph.',
          'Presently I heard a slight groan, and I knew it was the low stifled sound that arises from the bottom of the soul when overcharged with awe. When I had waited a long time without hearing him settle, I resolved to open a little crevice in the lantern—until a single dim ray, like the thread of a spider, fell straight upon the pale blue eye.',
        ],
      },
      {
        title: 'III. Beneath the Floorboards',
        paragraphs: [
          'When I had finished my quiet work, it was four o’clock—still dark as midnight. As the bell sounded the hour, there came a knocking at the street door. Three officers entered with perfect suavity, saying a neighbor had reported a strange sound during the night.',
          'I smiled—for what had I now to fear? I welcomed the gentlemen, offered chairs in the parlor, and led them through the house. In my overconfidence, I urged them to rest and converse while the rain tapped softly against the tall windowpanes.',
          'Yet ere long, I felt myself growing pale and wished them gone. My head ached, and I fancied a low, dull, quick ringing in my ears—much such a sound as a watch makes when enveloped in cotton. I talked more quickly, more vehemently; but the steady pulse only seemed to grow louder beneath the quiet floorboards.',
        ],
      },
    ],
  },
  {
    id: 'gift-of-the-magi',
    title: 'The Gift of the Magi',
    author: 'O. Henry',
    year: 1905,
    level: 'B1–B2',
    readTime: '7 min',
    filename: 'the-gift-of-the-magi-ohenry.epub',
    tagline: 'Warm dialogue & everyday idioms',
    description:
      'O. Henry’s beloved 1905 tale about generosity, sacrifice, and quiet devotion—packed with natural idioms and warm narrative voice.',
    chapters: [
      {
        title: 'I. One Dollar and Eighty-Seven Cents',
        paragraphs: [
          'One dollar and eighty-seven cents. That was all. And sixty cents of it was in pennies. Pennies saved one and two at a time by bulldozing the grocer and the vegetable man and the butcher until one’s cheeks burned with the silent imputation of parsimony that such close dealing implied. Three times Della counted it. One dollar and eighty-seven cents. And the next day would be Christmas.',
          'There was clearly nothing to do but flop down on the shabby little couch and sigh. So Della did it. While the mistress of the home is gradually subsiding from the first stage to the second, take a look at the home. A furnished flat at eight dollars per week. It did not exactly beggar description, but it certainly had that word on the lookout for the mendicancy squad.',
          'In the vestibule below was a letter-box into which no letter would go, and an electric button from which no mortal finger could coax a ring. Also appertaining thereunto was a card bearing the name “Mr. James Dillingham Young.”',
        ],
      },
      {
        title: 'II. Two Treasures',
        paragraphs: [
          'Now, there were two possessions of the James Dillingham Youngs in which they both took a mighty pride. One was Jim’s gold watch that had been his father’s and his grandfather’s. The other was Della’s hair. Had the Queen of Sheba lived in the flat across the airshaft, Della would have let her hair hang out the window some day to dry just to depreciate Her Majesty’s jewels and gifts.',
          'So now Della’s beautiful hair fell about her, rippling and shining like a cascade of brown waters. It reached below her knee and made itself almost a garment for her. And then she did it up again nervously and quickly. Once she faltered for a minute and stood still while a tear or two splashed on the worn red carpet.',
          'On went her old brown jacket; on went her old brown hat. With a whirl of skirts and with the brilliant sparkle still in her eyes, she fluttered out the door and down the stairs to the street. Where she stopped the sign read: “Mme. Sofronie. Hair Goods of All Kinds.”',
        ],
      },
      {
        title: 'III. The Wisest Gifts',
        paragraphs: [
          'At seven o’clock the coffee was made and the frying-pan was on the back of the stove, hot and ready to cook the chops. Jim was never late. Della doubled the fob chain in her hand and sat on the corner of the table near the door that he always entered. Then she heard his step on the stair away down on the first flight, and she turned white for just a moment.',
          'When Jim stepped inside, his eyes were fixed upon Della, and there was an expression in them that she could not read. Slowly he drew a package from his overcoat pocket and threw it upon the table. Within lay The Combs—pure tortoise shell, with jewelled rims—the very set she had admired for months in a Broadway window.',
          'And when she revealed the platinum fob chain she had chosen for his watch, Jim leaned back with a quiet smile. They had each traded away their dearest treasure to honor the other. And of all who give gifts, O. Henry reminds us, these two were the wisest.',
        ],
      },
    ],
  },
  {
    id: 'story-of-an-hour',
    title: 'The Story of an Hour',
    author: 'Kate Chopin',
    year: 1894,
    level: 'B2',
    readTime: '5 min',
    filename: 'the-story-of-an-hour-chopin.epub',
    tagline: 'Concise prose & subtle irony',
    description:
      'Kate Chopin’s crisp 1894 story exploring autonomy, grief, and sudden emotional clarity—a masterclass in tight narrative pacing.',
    chapters: [
      {
        title: 'I. The News',
        paragraphs: [
          'Knowing that Mrs. Mallard was afflicted with a heart trouble, great care was taken to break to her as gently as possible the news of her husband’s death. It was her sister Josephine who told her, in broken sentences; veiled hints that revealed in half concealing.',
          'Her husband’s friend Richards was there, too, near her. It was he who had been in the newspaper office when intelligence of the railroad disaster was received, with Brently Mallard’s name leading the list of missing travelers. He had only taken the time to assure himself of its truth by a second telegram.',
          'She did not hear the story as many women have heard the same, with a paralyzed inability to accept its significance. She wept at once, with sudden, wild abandonment, in her sister’s arms. When the storm of grief had spent itself she went away to her room alone. She would have no one follow her.',
        ],
      },
      {
        title: 'II. The Open Window',
        paragraphs: [
          'There stood, facing the open window, a comfortable, roomy armchair. Into this she sank, pressed down by a physical exhaustion that haunted her body and seemed to reach into her soul. She could see in the open square before her house the tops of trees that were all aquiver with the new spring life.',
          'The delicious breath of rain was in the air. In the street below a peddler was crying his wares. The notes of a distant song which someone was singing reached her faintly, and countless sparrows were twittering in the eaves.',
          'There were patches of blue sky showing here and there through the clouds that had met and piled one above the other in the west facing her window. She felt something coming to her and she was waiting for it, fearfully. When she abandoned herself a little whispered word escaped her slightly parted lips: “Free! Body and soul free!”',
        ],
      },
      {
        title: 'III. Down the Stairs',
        paragraphs: [
          'She did not stop to ask if it were or were not a monstrous joy that held her. A clear and exalted perception enabled her to dismiss the suggestion as trivial. She breathed a quick prayer that life might be long. It was only yesterday she had thought with a shudder that life might be long.',
          'She arose at length and opened the door to her sister’s importunities. There was a feverish triumph in her eyes, and she carried herself unwittingly like a goddess of Victory. She clasped her sister’s waist, and together they descended the stairs.',
          'Someone was opening the front door with a latchkey. It was Brently Mallard who entered, a little travel-stained, composedly carrying his grip-sack and umbrella. He had been far from the scene of the accident, and did not even know there had been one.',
        ],
      },
    ],
  },
  {
    id: 'happy-prince',
    title: 'The Happy Prince',
    author: 'Oscar Wilde',
    year: 1888,
    level: 'B1–B2',
    readTime: '6 min',
    filename: 'the-happy-prince-wilde.epub',
    tagline: 'Lyrical English & rich imagery',
    description:
      'Oscar Wilde’s timeless 1888 fable about empathy, beauty, and compassion—written in luminous, musical English.',
    chapters: [
      {
        title: 'I. Above the City',
        paragraphs: [
          'High above the city, on a tall column, stood the statue of the Happy Prince. He was gilded all over with thin leaves of fine gold, for eyes he had two bright sapphires, and a large red ruby glowed on his sword-hilt. He was very much admired indeed.',
          'One night there flew over the city a little Swallow. His friends had gone away to Egypt six weeks before, but he had stayed behind. He alighted just between the feet of the Happy Prince, thinking he had found a golden bedroom.',
          'Just as he was putting his head under his wing a large drop of water fell on him. He looked up and saw that the eyes of the Happy Prince were filled with tears, and tears were running down his golden cheeks. His face was so beautiful in the moonlight that the little Swallow was filled with pity.',
        ],
      },
      {
        title: 'II. The Red Ruby',
        paragraphs: [
          '“When I was alive and had a human heart,” answered the statue, “I did not know what tears were, for I lived in the Palace of Sans-Souci, where sorrow is not allowed to enter. Now that I am dead they have set me up here so high that I can see all the ugliness and all the misery of my city.”',
          '“Far away,” continued the statue in a low musical voice, “far away in a little street there is a poor house. A seamstress sits by the table, her hands red and worn from needlework. Little Swallow, will you not take her the ruby out of my sword-hilt?”',
          'So the Swallow picked out the great ruby from the Prince’s sword, and flew away with it in his beak over the roofs of the town. He passed by the cathedral tower, where the white marble angels were sculptured, and laid the ruby gently on the table beside the woman’s thimble.',
        ],
      },
      {
        title: 'III. Leaves of Fine Gold',
        paragraphs: [
          'Day after day, as the autumn chill sharpened into winter, the Swallow stayed to be the Prince’s messenger. He carried sapphires to a struggling young playwright in a garret and to a barefoot match-girl shivering in the square below.',
          '“Dear little Swallow,” said the Prince at last, “I am covered with fine gold. You must take it off, leaf by leaf, and give it to my poor; the living always think that gold can make them happy.”',
          'Leaf after leaf of the fine gold the Swallow picked off, till the Happy Prince looked quite dull and grey. Yet the children’s faces grew rosier, and they laughed and played games in the street as the first snow began to fall.',
        ],
      },
    ],
  },
];

export const SAMPLE_CLASSICS: SampleClassicMeta[] = CLASSICS.map(
  ({ id, title, author, year, level, readTime, filename, tagline }) => ({
    id,
    title,
    author,
    year,
    level,
    readTime,
    filename,
    tagline,
  })
);

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildChapterXhtml(title: string, paragraphs: string[]): string {
  const safeTitle = escapeXml(title);
  const body = paragraphs.map((p) => `  <p>${escapeXml(p)}</p>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>${safeTitle}</title></head>
<body>
  <h1>${safeTitle}</h1>
${body}
</body>
</html>`;
}

function buildNavXhtml(chapters: SampleClassicDef['chapters']): string {
  const items = chapters
    .map(
      (ch, idx) => `      <li><a href="ch${idx + 1}.xhtml">${escapeXml(ch.title)}</a></li>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head><title>Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
${items}
    </ol>
  </nav>
</body>
</html>`;
}

function buildContentOpf(def: SampleClassicDef): string {
  const manifestChapters = def.chapters
    .map(
      (_, idx) =>
        `    <item id="ch${idx + 1}" href="ch${idx + 1}.xhtml" media-type="application/xhtml+xml"/>`
    )
    .join('\n');
  const spineChapters = def.chapters
    .map((_, idx) => `    <itemref idref="ch${idx + 1}"/>`)
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:index-sample-${escapeXml(def.id)}</dc:identifier>
    <dc:title>${escapeXml(def.title)}</dc:title>
    <dc:creator>${escapeXml(def.author)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:description>${escapeXml(def.description)}</dc:description>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${manifestChapters}
  </manifest>
  <spine>
${spineChapters}
  </spine>
</package>`;
}

const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

export async function createSampleClassicEpub(classicId?: string): Promise<File> {
  const def =
    (classicId ? CLASSICS.find((c) => c.id === classicId) : undefined) ?? CLASSICS[0];

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', CONTAINER_XML);
  zip.file('OEBPS/content.opf', buildContentOpf(def));
  zip.file('OEBPS/nav.xhtml', buildNavXhtml(def.chapters));
  def.chapters.forEach((ch, idx) => {
    zip.file(`OEBPS/ch${idx + 1}.xhtml`, buildChapterXhtml(ch.title, ch.paragraphs));
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });

  return new File([blob], def.filename, {
    type: 'application/epub+zip',
  });
}
