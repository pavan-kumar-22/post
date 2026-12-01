import MessagingPage, { SendForm } from './MessagingPage.jsx'

const NOTES = {
  test: 'TEST MODE: no email is sent.',
  live: 'LIVE MODE: real emails are sent through Amazon SES.',
}

export default function Email() {
  return (
    <MessagingPage title="Email" service="email" notes={NOTES}>
      {(post) => (
        <SendForm
          title="Send email"
          button="Send email"
          run={async (values) => {
            const result = await post('/email/send', values)
            return `Accepted: ${result.id}`
          }}
        >
          <label>
            To
            <input name="to" type="email" required />
          </label>
          <label>
            Subject
            <input name="subject" maxLength={200} required />
          </label>
          <label>
            Message
            <textarea name="text" rows={6} required />
          </label>
        </SendForm>
      )}
    </MessagingPage>
  )
}
