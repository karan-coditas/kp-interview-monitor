import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Howl } from 'howler';
import { SOCKET_EVENTS } from '@ivms/shared';
import { useSocket } from './socket-context';
import { useAuth } from './auth-context';

interface SlotPayload {
  slotId?: string;
  visitId?: string;
  roomName?: string;
  scheduledEnd?: string;
  candidateName?: string;
}

interface VisitArrivedPayload {
  visitId?: string;
  candidateName?: string;
}

export function useSocketToasts() {
  const socket = useSocket();
  const { user } = useAuth();
  const overtimeSound = useRef<Howl | null>(null);

  function getOvertimeSound(): Howl {
    if (!overtimeSound.current) {
      overtimeSound.current = new Howl({
        src: ['/sounds/overtime.mp3'],
        volume: 1.0,
      });
    }
    return overtimeSound.current;
  }

  useEffect(() => {
    if (!socket) return;

    function onSlotExpired(data: SlotPayload) {
      const msg = data.candidateName
        ? `${data.candidateName} — slot expired in ${data.roomName ?? 'cabin'}`
        : 'Slot expired — overtime';

      toast.error(msg, { duration: 0, closeButton: true });

      // Security personnel cannot mute the overtime sound (NTF-03 / BR)
      if (user?.role === 'SECURITY' || user?.role === 'ADMIN' || user?.role === 'TA') {
        getOvertimeSound().play();
      }
    }

    function onSlotWarning(data: SlotPayload) {
      const msg = data.candidateName
        ? `${data.candidateName} — 10 min remaining in ${data.roomName ?? 'cabin'}`
        : 'Slot ending soon — 10 min warning';
      toast.warning(msg, { duration: 8000 });
    }

    function onSlotExtended(data: SlotPayload) {
      const msg = data.candidateName
        ? `Slot extended for ${data.candidateName} in ${data.roomName ?? 'cabin'}`
        : 'Slot has been extended';
      toast.info(msg, { duration: 5000 });
    }

    function onVisitArrived(data: VisitArrivedPayload) {
      const msg = data.candidateName
        ? `${data.candidateName} has arrived at the gate`
        : 'Candidate arrived at gate';
      toast.info(msg, { duration: 6000 });
    }

    socket.on(SOCKET_EVENTS.SLOT_EXPIRED, onSlotExpired);
    socket.on(SOCKET_EVENTS.SLOT_WARNING, onSlotWarning);
    socket.on(SOCKET_EVENTS.SLOT_EXTENDED, onSlotExtended);
    socket.on(SOCKET_EVENTS.VISIT_ARRIVED, onVisitArrived);

    return () => {
      socket.off(SOCKET_EVENTS.SLOT_EXPIRED, onSlotExpired);
      socket.off(SOCKET_EVENTS.SLOT_WARNING, onSlotWarning);
      socket.off(SOCKET_EVENTS.SLOT_EXTENDED, onSlotExtended);
      socket.off(SOCKET_EVENTS.VISIT_ARRIVED, onVisitArrived);
    };
  }, [socket, user?.role]);
}
