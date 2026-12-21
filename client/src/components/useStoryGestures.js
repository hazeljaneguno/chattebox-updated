import { useRef } from 'react';

export default function useStoryGestures({onPause,onResume,onNext,onPrevious}) {
  const gesture = useRef(null);
  function cancel(event) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    onResume();
  }
  return {
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      gesture.current = {pointerId:event.pointerId,x:event.clientX,y:event.clientY,time:performance.now()};
      event.currentTarget.setPointerCapture(event.pointerId);
      onPause();
    },
    onPointerUp(event) {
      const start=gesture.current;
      if (!start || start.pointerId!==event.pointerId) return;
      gesture.current=null;
      const dx=event.clientX-start.x,dy=event.clientY-start.y;
      const bounds=event.currentTarget.getBoundingClientRect();
      if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)) {
        if(dx<0) onNext(); else onPrevious();
      } else if(performance.now()-start.time<250 && Math.abs(dx)<10 && Math.abs(dy)<10) {
        if(event.clientX<bounds.left+bounds.width/2) onPrevious(); else onNext();
      }
      onResume();
    },
    onPointerCancel:cancel,
    onLostPointerCapture:cancel,
    onContextMenu:event=>event.preventDefault()
  };
}
