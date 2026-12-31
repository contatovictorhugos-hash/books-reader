import JSZip from 'jszip';

const COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
  <rect width="600" height="900" fill="#231D1A"/>
  <rect x="44" y="44" width="512" height="812" fill="none" stroke="#B85635" stroke-width="1.5" stroke-opacity="0.55"/>
  <rect x="56" y="56" width="488" height="788" fill="none" stroke="#EAE5DC" stroke-width="0.75" stroke-opacity="0.22"/>
  <circle cx="300" cy="360" r="108" fill="none" stroke="#B85635" stroke-width="1.5" stroke-opacity="0.65"/>
  <circle cx="300" cy="360" r="74" fill="#B85635" fill-opacity="0.14" stroke="#EAE5DC" stroke-width="0.75" stroke-opacity="0.3"/>
  <circle cx="300" cy="360" r="24" fill="#EAE5DC" fill-opacity="0.88"/>
  <circle cx="307" cy="354" r="6" fill="#231D1A"/>
  <text x="300" y="160" text-anchor="middle" font-family="Georgia, serif" font-size="18" letter-spacing="6" fill="#D9835F">CLASSIC EDITION</text>
  <text x="300" y="585" text-anchor="middle" font-family="Georgia, serif" font-size="52" fill="#EAE5DC">The Tell-Tale</text>
  <text x="300" y="646" text-anchor="middle" font-family="Georgia, serif" font-size="56" font-style="italic" fill="#EAE5DC">Heart</text>
  <line x1="230" y1="692" x2="370" y2="692" stroke="#B85635" stroke-width="1.5"/>
  <text x="300" y="746" text-anchor="middle" font-family="Georgia, serif" font-size="22" letter-spacing="4" fill="#C7C0B5">EDGAR ALLAN POE</text>
  <text x="300" y="790" text-anchor="middle" font-family="Georgia, serif" font-size="14" letter-spacing="3" fill="#8E877D">1843</text>
</svg>`;

const CH1 = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>I. The Old Man's Eye</title></head>
<body>
  <h1>I. The Old Man’s Eye</h1>
  <p>True! Nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad? The disease had sharpened my senses—not destroyed—not dulled them. Above all was the sense of hearing acute. I heard all things in the heaven and in the earth. I heard many things in hell. How, then, am I mad? Hearken! And observe how healthily—how calmly I can tell you the whole story.</p>
  <p>It is impossible to say how first the idea entered my brain; but once conceived, it haunted me day and night. Object there was none. Passion there was none. I loved the old man. He had never wronged me. He had never given me insult. For his gold I had no desire. I think it was his eye! Yes, it was this! He had the eye of a vulture—a pale blue eye, with a film over it. Whenever it fell upon me, my blood ran cold; and so by degrees—very gradually—I made up my mind to take the life of the old man, and thus rid myself of the eye forever.</p>
  <p>Now this is the point. You fancy me mad. Madmen know nothing. But you should have seen me. You should have seen how wisely I proceeded—with what caution—with what foresight—with what dissimulation I went to work! I was never kinder to the old man than during the whole week before I killed him.</p>
</body>
</html>`;

const CH2 = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>II. The Eighth Night</title></head>
<body>
  <h1>II. The Eighth Night</h1>
  <p>And every night, about midnight, I turned the latch of his door and opened it—oh so gently! And then, when I had made an opening sufficient for my head, I put in a dark lantern, all closed, closed, that no light shone out, and then I thrust in my head. Oh, you would have laughed to see how cunningly I thrust it in! I moved it slowly—very, very slowly, so that I might not disturb the old man’s sleep.</p>
  <p>Upon the eighth night I was more than usually cautious in opening the door. A watch’s minute hand moves more quickly than did mine. Never before that night had I felt the extent of my own powers—of my sagacity. I could scarcely contain my feelings of triumph. To think that there I was, opening the door, little by little, and he not even to dream of my secret deeds or thoughts.</p>
  <p>Presently I heard a slight groan, and I knew it was the groan of mortal terror. It was not a groan of pain or of grief—oh, no!—it was the low stifled sound that arises from the bottom of the soul when overcharged with awe. I knew the sound well. Many a night, just at midnight, when all the world slept, it has welled up from my own bosom, deepening, with its dreadful echo, the terrors that distracted me.</p>
  <p>When I had waited a long time, very patiently, without hearing him lie down, I resolved to open a little—a very, very little crevice in the lantern. So I opened it—you cannot imagine how stealthily, stealthily—until, at length a simple dim ray, like the thread of the spider, shot from out the crevice and fell full upon the vulture eye.</p>
  <p>It was open—wide, wide open—and I grew furious as I gazed upon it. I saw it with perfect distinctness—all a dull blue, with a hideous veil over it that chilled the very marrow in my bones. I could see nothing else of the old man’s face or person, for I had directed the ray, as if by instinct, precisely upon the damned spot.</p>
</body>
</html>`;

const CH3 = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head><title>III. The Beating Beneath the Floorboards</title></head>
<body>
  <h1>III. The Beating Beneath the Floorboards</h1>
  <p>When I had made an end of these labors, it was four o’clock—still dark as midnight. As the bell sounded the hour, there came a knocking at the street door. I went down to open it with a light heart—for what had I now to fear? There entered three men, who introduced themselves, with perfect suavity, as officers of the police.</p>
  <p>I smiled—for what had I to fear? I bade the gentlemen welcome. The shriek, I said, was my own in a dream. The old man, I mentioned, was absent in the country. I took my visitors all over the house. I bade them search—search well. I led them, at length, to his chamber. In the enthusiasm of my confidence, I brought chairs into the room, and desired them here to rest from their fatigues, while I myself, in the wild audacity of my perfect triumph, placed my own seat upon the very spot beneath which reposed the corpse of the victim.</p>
  <p>The officers were satisfied. My manner had convinced them. I was singularly at ease. They sat, and while I answered cheerily, they chatted of familiar things. But, ere long, I felt myself getting pale and wished them gone. My head ached, and I fancied a ringing in my ears; but still they sat and still chatted.</p>
  <p>It was a low, dull, quick sound—much such a sound as a watch makes when enveloped in cotton. I gasped for breath—and yet the officers heard it not. I talked more quickly—more vehemently; but the noise steadily increased. I arose and argued about trifles, in a high key and with violent gesticulations; but the noise steadily increased. Why would they not be gone?</p>
  <p>Was it possible they heard not? Almighty God!—no, no! They heard!—they suspected!—they knew!—they were making a mockery of my horror! Anything was preferable to this derision! I could bear those hypocritical smiles no longer! I felt that I must scream or die!—and now—again!—hark! louder! louder! louder!</p>
  <blockquote>“Villains!” I shrieked, “dissemble no more! I admit the deed!—tear up the planks! Here, here!—It is the beating of his hideous heart!”</blockquote>
</body>
</html>`;

const NAV_XHTML = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head><title>Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      <li><a href="ch1.xhtml">I. The Old Man’s Eye</a></li>
      <li><a href="ch2.xhtml">II. The Eighth Night</a></li>
      <li><a href="ch3.xhtml">III. The Beating Beneath the Floorboards</a></li>
    </ol>
  </nav>
</body>
</html>`;

const CONTENT_OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:index-sample-tell-tale-heart</dc:identifier>
    <dc:title>The Tell-Tale Heart</dc:title>
    <dc:creator>Edgar Allan Poe</dc:creator>
    <dc:language>en</dc:language>
    <dc:description>Edgar Allan Poe’s classic 1843 psychological tale of obsession, guilt, and acute paranoia—rich with literary English vocabulary to practice in context.</dc:description>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="cover" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="ch3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`;

const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

export async function createSampleClassicEpub(): Promise<File> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', CONTAINER_XML);
  zip.file('OEBPS/content.opf', CONTENT_OPF);
  zip.file('OEBPS/nav.xhtml', NAV_XHTML);
  zip.file('OEBPS/cover.svg', COVER_SVG);
  zip.file('OEBPS/ch1.xhtml', CH1);
  zip.file('OEBPS/ch2.xhtml', CH2);
  zip.file('OEBPS/ch3.xhtml', CH3);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });

  return new File([blob], 'the-tell-tale-heart-poe.epub', {
    type: 'application/epub+zip',
  });
}
