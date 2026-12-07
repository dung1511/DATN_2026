import React from 'react';
import { OrderTimeline, OrderTimelineProps } from './OrderTimeline';

export const StatusTimeline: React.FC<OrderTimelineProps> = (props) => {
  return <OrderTimeline {...props} />;
};
