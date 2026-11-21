import { Button } from '@tnp/ui/components/button';
import { Field } from '@tnp/ui/components/field';
import { Input } from '@tnp/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@tnp/ui/components/select';
import { Textarea } from '@tnp/ui/components/textarea';

const ROLES = ['T&P officer or staff', 'Principal, director or dean', 'Faculty', 'Other'] as const;

// shortcut: disabled until the lead endpoint (#35) exists; it wires submit, validation and states.
export function ContactForm() {
  return (
    <form
      aria-labelledby="contact-form-title"
      aria-describedby="contact-note"
      className="grid gap-6 sm:grid-cols-2"
    >
      <Field label="Your name">
        <Input name="name" autoComplete="name" disabled />
      </Field>
      <Field label="Work email">
        <Input name="email" type="email" autoComplete="email" disabled />
      </Field>
      <Field label="College name">
        <Input name="collegeName" autoComplete="organization" disabled />
      </Field>
      <Field label="Phone (optional)">
        <Input name="phone" type="tel" autoComplete="tel" disabled />
      </Field>
      <Field label="Your role" className="sm:col-span-2">
        <Select name="role" disabled>
          <SelectTrigger>
            <SelectValue placeholder="Choose your role" />
          </SelectTrigger>
          <SelectContent>
            {ROLES.map((role) => (
              <SelectItem key={role} value={role}>
                {role}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="What would you like to see? (optional)" className="sm:col-span-2">
        <Textarea name="message" rows={4} disabled />
      </Field>
      <p id="contact-note" className="type-body-dense text-ink-muted sm:col-span-2">
        Coming soon: demo requests are not open yet.
      </p>
      <Button type="submit" disabled className="sm:col-span-2 sm:justify-self-start">
        Book a demo
      </Button>
    </form>
  );
}
