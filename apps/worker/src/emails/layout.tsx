import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import type { ReactNode } from 'react';

// Email clients ignore CSS variables, so the brand colours are written out here. They are the
// design tokens: navy header and ink, cream ground, one coral action with navy text.
const NAVY = '#111827';
const CREAM = '#FFF7ED';
const SLATE = '#5B6170';
const LINE = '#EADFCF';
const CORAL = '#FF6B6B';
const FONT = "'Public Sans', Arial, Helvetica, sans-serif";

const text = {
  fontFamily: FONT,
  color: NAVY,
  fontSize: '16px',
  lineHeight: '24px',
  margin: '0 0 16px',
};

/** The frame of every email: navy header, cream body, navy text, one coral button. */
export function EmailLayout(props: {
  preview: string;
  heading: string;
  button?: { label: string; href: string };
  /** The name in the header; the product's by default. */
  brand?: string;
  /** The line under the content, for who is getting the email and why. */
  footer?: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{props.preview}</Preview>
      <Body style={{ backgroundColor: CREAM, margin: 0, padding: '24px 12px', fontFamily: FONT }}>
        <Container style={{ maxWidth: '600px', margin: '0 auto' }}>
          <Section
            style={{ backgroundColor: NAVY, padding: '20px 24px', borderRadius: '8px 8px 0 0' }}
          >
            <Text
              style={{
                fontFamily: FONT,
                color: CREAM,
                fontSize: '20px',
                fontWeight: 700,
                margin: 0,
              }}
            >
              {props.brand ?? 'T&P Portal'}
            </Text>
          </Section>
          <Section style={{ padding: '32px 24px 8px' }}>
            <Text
              style={{
                ...text,
                fontSize: '24px',
                lineHeight: '32px',
                fontWeight: 700,
              }}
            >
              {props.heading}
            </Text>
            {props.children}
            {props.button ? (
              <>
                <Button
                  href={props.button.href}
                  style={{
                    backgroundColor: CORAL,
                    color: NAVY,
                    fontFamily: FONT,
                    fontWeight: 700,
                    fontSize: '16px',
                    padding: '12px 20px',
                    borderRadius: '8px',
                    textDecoration: 'none',
                    display: 'inline-block',
                  }}
                >
                  {props.button.label}
                </Button>
                <Text style={{ ...text, color: SLATE, fontSize: '14px', margin: '24px 0 0' }}>
                  If the button does not work, copy this link into your browser:{' '}
                  <Link href={props.button.href} style={{ color: NAVY }}>
                    {props.button.href}
                  </Link>
                </Text>
              </>
            ) : null}
          </Section>
          <Hr style={{ borderColor: LINE, margin: '24px' }} />
          <Text style={{ ...text, color: SLATE, fontSize: '13px', padding: '0 24px' }}>
            {props.footer ??
              'You are getting this email because of your account on the T&P Portal, your college’s placement platform.'}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const P = (props: { children: ReactNode }) => <Text style={text}>{props.children}</Text>;
