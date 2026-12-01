import { useState } from 'react'
import MessagingPage, { SendForm } from './MessagingPage.jsx'

const NOTES = {
  test: 'TEST MODE: no SMS is sent. The code is always 123456.',
  live: 'LIVE MODE: real SMS are sent and use your 2Factor credits.',
}
const phone = {
  type: 'tel',
  pattern: '(\\+91)?[6-9][0-9]{9}',
  title: '10-digit Indian mobile number',
  required: true,
}

function Forms({ post }) {
  const [sessionId, setSessionId] = useState('')

  return (
    <>
      <SendForm
        title="Send OTP"
        button="Send code"
        run={async (values) => {
          const result = await post('/sms/otp', values)
          setSessionId(result.sessionId)
          return result.testOtp
            ? `Test code: ${result.testOtp}`
            : 'Code sent to your phone'
        }}
      >
        <label>
          Mobile number
          <input name="phone" {...phone} />
        </label>
      </SendForm>

      {sessionId && (
        <SendForm
          key={sessionId}
          title="Verify OTP"
          button="Verify"
          run={async ({ otp }) => {
            await post('/sms/otp/verify', { sessionId, otp })
            return 'Number verified'
          }}
        >
          <label>
            Code
            <input
              name="otp"
              inputMode="numeric"
              pattern="[0-9]{4,6}"
              required
            />
          </label>
        </SendForm>
      )}

      <SendForm
        title="Send template message"
        button="Send SMS"
        run={async (values) => {
          const result = await post('/sms/send', {
            ...values,
            variables: values.variables
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
          })
          return `Accepted: ${result.id}`
        }}
      >
        <label>
          Mobile number
          <input name="phone" {...phone} />
        </label>
        <label>
          Approved template name
          <input name="templateName" required />
        </label>
        <label>
          Template values, one per line (optional)
          <textarea name="variables" rows={3} />
        </label>
      </SendForm>
    </>
  )
}

export default function Sms() {
  return (
    <MessagingPage title="SMS" service="sms" notes={NOTES}>
      {(post) => <Forms post={post} />}
    </MessagingPage>
  )
}
