package reminders

import (
	"context"
	"fmt"
	"net/url"
	"strings"
)

type MessageProvider interface {
	Name() string
	GenerateLink(channel, phone, message string) string
	Send(ctx context.Context, to, message string) error
}

type ClickToSendProvider struct{}

func NewClickToSendProvider() *ClickToSendProvider {
	return &ClickToSendProvider{}
}

func (p *ClickToSendProvider) Name() string {
	return "click_to_send"
}

func (p *ClickToSendProvider) GenerateLink(channel, phone, message string) string {
	cleanPhone := sanitizePhone(phone)
	encodedMsg := url.QueryEscape(message)

	switch channel {
	case "whatsapp":
		// wa.me format: https://wa.me/1234567890?text=Hello
		return fmt.Sprintf("https://wa.me/%s?text=%s", cleanPhone, encodedMsg)
	case "sms":
		// sms: URL format: sms:1234567890?body=Hello
		return fmt.Sprintf("sms:%s?body=%s", cleanPhone, encodedMsg)
	default:
		return ""
	}
}

func (p *ClickToSendProvider) Send(ctx context.Context, to, message string) error {
	// Ready for future integration with Twilio, Gupshup, or Infobip
	return nil
}

func sanitizePhone(phone string) string {
	var sb strings.Builder
	for _, r := range phone {
		if r >= '0' && r <= '9' {
			sb.WriteRune(r)
		}
	}
	return sb.String()
}

