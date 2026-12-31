import type { Campaign, PlayerCharacter } from '../types';

export function playerSheetCampaigns(
  campaigns: Campaign[],
  assigned: Record<string, PlayerCharacter[]>,
  joinedIds: string[],
  bookedIds: string[],
) {
  const available = campaigns.filter(campaign => {
    if (campaign.concluded_at || !assigned[campaign.id]?.length) return false;
    if (campaign.type === 'long') return joinedIds.includes(campaign.id);
    if (campaign.type === 'quest') return true;
    return bookedIds.includes(campaign.id);
  });
  return [
    ...available.filter(c => c.type === 'long'),
    ...available.filter(c => c.type !== 'long'),
  ];
}
