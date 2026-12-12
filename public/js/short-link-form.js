// Included by both PHP dashboards in their existing script context.
(function setupShortLinkForms() {
  const field = id => document.getElementById(id);
  const destination = field('shortDestinationForm');
  const distribution = field('shortDistributionForm');
  if (!destination || !distribution) return;
  const target = field('shortTarget');
  const id = field('shortDestinationId');
  let revision = 0;
  let registered = '';
  let creating = false;

  function invalidate() {
    revision++;
    registered = id.value = '';
    distribution.hidden = true;
    distribution.style.display = 'none';
    shortDestinationMessage('');
  }
  target.addEventListener('input', invalidate);
  destination.addEventListener('submit', async event => {
    event.preventDefault();
    if (creating) return;
    invalidate();
    const request = revision;
    const url = target.value;
    shortDestinationMessage('Checking destination…');
    try {
      const { body, status } = await shortApi({ action: 'destination', target_url: url });
      if (request !== revision || target.value !== url) return;
      if (!body.destination?.id) throw new Error('No destination returned.');
      const count = Number(body.distribution_count || 0);
      if (status === 409 && count && destination.dataset.existing === 'search') {
        const search = new URLSearchParams({ tab: 'short-links', sl_search: body.destination.target_url });
        window.location.assign(window.location.pathname + '?' + search);
        return;
      }
      registered = url;
      id.value = body.destination.id;
      distribution.hidden = false;
      distribution.style.display = 'flex';
      shortDestinationMessage(count
        ? 'Existing links: ' + count + '. You can still create your own link below.'
        : 'Destination registered. Create a link below.');
    } catch (error) {
      if (request === revision) shortDestinationMessage(error.message, true);
    }
  });

  distribution.addEventListener('submit', async event => {
    event.preventDefault();
    if (creating) return;
    if (!id.value || target.value !== registered) {
      invalidate();
      shortDestinationMessage('Check the destination again before creating a link.', true);
      return;
    }
    creating = target.disabled = true;
    try {
      const { body } = await shortApi({
        action: 'distribution',
        destination_id: id.value,
        label: field('shortLabel').value,
        campaign: field('shortCampaign').value,
        recipient_ref: field('shortRecipient').value,
      });
      const link = 'https://kssmi.com/' + body.link.code;
      shortDestinationMessage('Created ' + link);
      shortCopy(link);
      setTimeout(() => location.reload(), 500);
    } catch (error) {
      creating = target.disabled = false;
      shortDestinationMessage(error.message, true);
    }
  });
})();
