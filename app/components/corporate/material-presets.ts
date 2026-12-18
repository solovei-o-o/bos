export const materialPresets = [
  {
    name: 'Service A · Service enquiry', channel: 'meta',
    text: 'Need help with a garage door that sticks, makes noise, or won’t close properly? Tell us what’s happening and share your ZIP code so the team can check service availability and discuss the next step.',
  },
  {
    name: 'Service A · Search ad', channel: 'google',
    text: [
      'Headlines','Group A Door Service','Ask About Group A Door Repair','Check Local Availability',
      '', 'Descriptions','Tell us about your garage door issue and ask about service in your ZIP code.',
      'Send a repair enquiry. The team will review your request and discuss next steps.',
    ].join('\n'),
  },
  {
    name: 'Group B · Project enquiry', channel: 'meta',
    text: 'Considering an accessory dwelling unit on your California property? Share your ZIP code, what you have in mind, and your timeline. Request a conversation about planning your Group B project.',
  },
  {
    name: 'Group B · Search ad', channel: 'google',
    text: [
      'Headlines','Plan Your California Group B','Explore Your Group B Project','Ask About an Group B',
      '', 'Descriptions','Tell us your ZIP code and goals for an accessory dwelling unit on your property.',
      'Request a conversation about your Group B plans, budget, and timeline.',
    ].join('\n'),
  },
] as const;
