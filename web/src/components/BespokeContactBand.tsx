import { MessageCircle } from 'lucide-react';
import { buildWhatsAppHref, DEFAULT_WHATSAPP_PHONE } from '../lib/format';

export interface BespokeContactBandProps {
  title: string;
  descriptionPrefix: string;
  buttonLabel: string;
  prefillMessage: string;
  storePhone?: string | null;
  whatsappDigits?: string | null;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-rule focus-visible:ring-offset-2';

/**
 * Calm horizontal invitation for bespoke or bulk chocolate orders via WhatsApp.
 */
export function BespokeContactBand({
  title,
  descriptionPrefix,
  buttonLabel,
  prefillMessage,
  storePhone,
  whatsappDigits,
}: BespokeContactBandProps) {
  const displayPhone = storePhone || DEFAULT_WHATSAPP_PHONE;
  const waHref = buildWhatsAppHref(whatsappDigits, prefillMessage);

  return (
    <section className="bg-white border-t border-[#E6DED3] py-14 sm:py-16">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-[32px] sm:text-[38px] font-normal leading-[1.15] text-[#2F140D]">
            {title}
          </h2>
          <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[#5C463E]">
            {descriptionPrefix}{' '}
            <span className="tabular-price font-medium text-[#2F140D]">{displayPhone}</span>.
          </p>
        </div>

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center justify-center gap-2.5 px-7 min-h-[48px] rounded-[6px] border border-[#2F140D] bg-transparent hover:bg-[#F5EFEA] text-[#2F140D] text-[15px] font-medium whitespace-nowrap transition-colors ${FOCUS_RING}`}
        >
          <MessageCircle className="w-[18px] h-[18px] stroke-[1.75]" aria-hidden="true" />
          {buttonLabel}
        </a>
      </div>
    </section>
  );
}
