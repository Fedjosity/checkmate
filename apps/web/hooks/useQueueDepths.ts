import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSocket } from '../lib/socket/client';
import { getQueueDepths, QueueDepthData } from '../lib/api/matchmaking';

const QUEUE_DEPTHS_KEY = ['matchmaking', 'depths'] as const;

export const useQueueDepths = () => {
  const queryClient = useQueryClient();

  const { data: depths = [] } = useQuery<QueueDepthData[]>({
    queryKey: QUEUE_DEPTHS_KEY,
    queryFn: getQueueDepths,
    staleTime: 30_000,
  });

  useEffect(() => {
    const socket = getSocket();

    const onUpdate = (data: QueueDepthData) => {
      queryClient.setQueryData<QueueDepthData[]>(QUEUE_DEPTHS_KEY, (prev = []) => {
        const existing = prev.findIndex(
          (d) =>
            d.mode === data.mode &&
            d.timeControlId === data.timeControlId &&
            d.stakeAmountCrowns === data.stakeAmountCrowns
        );

        if (existing >= 0) {
          const next = [...prev];
          next[existing] = data;
          return next;
        }
        return [...prev, data];
      });
    };

    socket.on('matchmaking:queue_update', onUpdate);
    return () => {
      socket.off('matchmaking:queue_update', onUpdate);
    };
  }, [queryClient]);

  const getDepth = (mode: string, timeControlId: string, stakeAmountCrowns: number) => {
    const entry = depths.find(
      (d) =>
        d.mode === mode &&
        d.timeControlId === timeControlId &&
        d.stakeAmountCrowns === stakeAmountCrowns
    );
    return entry?.depth || 0;
  };

  return { depths, getDepth };
};
