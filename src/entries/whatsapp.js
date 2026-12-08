// Content script of WhatsApp Web: only acts when there is a report from SIGA
// waiting to be sent in this tab.
import { initWhatsapp } from '../whatsapp/init.js';

if (window.top === window) initWhatsapp();
