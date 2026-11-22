/** @jsxRuntime automatic */
/** @jsxImportSource react */
import {
  Document,
  Font,
  Link,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from '@react-pdf/renderer';
import type { ResumeData, ResumeEntry, ResumeSection } from '@tnp/shared';
import { Fragment } from 'react';

// Server only (the worker): the resume follows Jake's single-column LaTeX resume, set in
// Computer Modern Unicode (CMU Serif, SIL OFL; licence in ./fonts/OFL.txt).
const FAMILY = 'CMU Serif';

/** Registers the resume's font files; `dir` is the folder holding them (./fonts here). */
export function registerResumeFonts(dir: string) {
  const file = (name: string) => `${dir}/cmu-serif-${name}.ttf`;
  Font.register({
    family: FAMILY,
    fonts: [
      { src: file('500-roman') },
      { src: file('700-roman'), fontWeight: 'bold' },
      { src: file('500-italic'), fontStyle: 'italic' },
      { src: file('700-italic'), fontWeight: 'bold', fontStyle: 'italic' },
    ],
  });
  // Words are never split across lines.
  Font.registerHyphenationCallback((word) => [word]);
}

const s = StyleSheet.create({
  page: {
    fontFamily: FAMILY,
    fontSize: 10.5,
    lineHeight: 1.25,
    paddingTop: 30,
    paddingBottom: 30,
    paddingHorizontal: 38,
    color: '#000000',
  },
  name: { textAlign: 'center', fontWeight: 'bold', fontSize: 24, lineHeight: 1.1 },
  contacts: { textAlign: 'center', fontSize: 9.5, marginTop: 4 },
  link: { color: '#000000', textDecoration: 'underline' },
  section: { marginTop: 8 },
  heading: {
    fontSize: 13,
    borderBottomWidth: 0.6,
    borderBottomColor: '#000000',
    paddingBottom: 1,
    marginBottom: 4,
  },
  entry: { marginBottom: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  title: { fontWeight: 'bold', flexShrink: 1, paddingRight: 8 },
  note: { fontStyle: 'italic', fontWeight: 'normal' },
  sub: { fontStyle: 'italic', fontSize: 9.5, flexShrink: 1, paddingRight: 8 },
  subRight: { fontStyle: 'italic', fontSize: 9.5 },
  bullets: { marginTop: 1, paddingLeft: 12 },
  bullet: { flexDirection: 'row', fontSize: 9.5, marginTop: 1 },
  dot: { width: 9 },
  bulletText: { flex: 1 },
  skills: { paddingLeft: 6, fontSize: 9.5 },
  skillLabel: { fontWeight: 'bold' },
});

/** Small capitals drawn with real capitals: lower-case letters become capitals at 80%. */
function SmallCaps({ text, size }: { text: string; size: number }) {
  const parts = text.split(/([a-z]+)/);
  return (
    <>
      {parts.map((part, i) =>
        /^[a-z]+$/.test(part) ? (
          <Text key={i} style={{ fontSize: size * 0.8 }}>
            {part.toUpperCase()}
          </Text>
        ) : (
          <Text key={i}>{part}</Text>
        ),
      )}
    </>
  );
}

function Entry({ e }: { e: ResumeEntry }) {
  return (
    <View style={s.entry} wrap={false}>
      <View style={s.row}>
        <Text style={s.title}>
          {e.title}
          {e.titleNote && <Text style={s.note}> | {e.titleNote}</Text>}
        </Text>
        {e.when && <Text>{e.when}</Text>}
      </View>
      {(e.subtitle || e.where) && (
        <View style={s.row}>
          <Text style={s.sub}>{e.subtitle ?? ''}</Text>
          {e.where && <Text style={s.subRight}>{e.where}</Text>}
        </View>
      )}
      {e.bullets.length > 0 && (
        <View style={s.bullets}>
          {e.bullets.map((b, i) => (
            <View key={i} style={s.bullet}>
              <Text style={s.dot}>•</Text>
              <Text style={s.bulletText}>{b}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Section({ section }: { section: ResumeSection }) {
  return (
    <View style={s.section}>
      <Text style={s.heading} minPresenceAhead={40}>
        <SmallCaps text={section.title} size={13} />
      </Text>
      {section.kind === 'entries' ? (
        section.entries.map((e, i) => <Entry key={i} e={e} />)
      ) : (
        <View style={s.skills}>
          {section.lines.map((l) => (
            <Text key={l.label}>
              <Text style={s.skillLabel}>{l.label}</Text>: {l.value}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

/** The resume: A4, one column, real text (no images), so it reads well in ATS parsers. */
export function ResumeDocument({ data }: { data: ResumeData }) {
  return (
    <Document title={`${data.name} – Resume`} author={data.name} subject="Resume">
      <Page size="A4" style={s.page}>
        <Text style={s.name}>
          <SmallCaps text={data.name} size={24} />
        </Text>
        <Text style={s.contacts}>
          {data.contacts.map((c, i) => (
            <Fragment key={c.text}>
              {i > 0 && '  |  '}
              {c.href ? (
                <Link src={c.href} style={s.link}>
                  {c.text}
                </Link>
              ) : (
                c.text
              )}
            </Fragment>
          ))}
        </Text>
        {data.sections.map((section) => (
          <Section key={section.title} section={section} />
        ))}
      </Page>
    </Document>
  );
}

/** The resume as PDF bytes. Call registerResumeFonts first. */
export const renderResume = (data: ResumeData) => renderToBuffer(<ResumeDocument data={data} />);
