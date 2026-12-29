// Every shared component on one page, so all four parts can see what's available.
import { useState } from 'react';
import type { Item, Rating } from '../../../shared/types';
import {
  Banner,
  Button,
  ConditionScale,
  ItemHeader,
  LabelTag,
  Panel,
  PhotoPair,
  RatingPicker,
  RoomNav,
} from '../../design';
import './Design.css';

const example: Item = {
  id: 0,
  room: 'Hallway',
  check: 'Example item',
  ageAtMoveIn: '2 years',
  moveIn: { rating: 5, note: '', photos: [] },
  moveOut: { rating: 2, note: 'Example note', photos: [] },
  suggestion: null,
  decision: null,
};

export function DesignScreen() {
  const [rating, setRating] = useState<Rating | null>(2);
  const [room, setRoom] = useState('Kitchen');
  return (
    <div className="design">
      <h1>Design reference</h1>
      <section>
        <h2>Condition scale</h2>
        <p className="muted">Outlined is move-in, gold is move-out.</p>
        <div className="design__scales">
          <ConditionScale moveIn={5} moveOut={2} />
          <ConditionScale moveIn={4} moveOut={3} />
          <ConditionScale moveIn={4} moveOut={4} />
          <ConditionScale moveIn={2} moveOut={5} />
          <ConditionScale moveIn={null} moveOut={3} />
          <ConditionScale moveIn={4} moveOut={null} />
          <ConditionScale moveIn={4} />
        </div>
      </section>
      <section>
        <h2>Labels</h2>
        <div className="design__line">
          {(['wear', 'damage', 'maintenance', 'unsure', 'better', 'none', 'unsafe'] as const).map((kind) => (
            <LabelTag key={kind} kind={kind} />
          ))}
        </div>
      </section>
      <section>
        <h2>Buttons</h2>
        <div className="design__line">
          <Button kind="main">Save and go to next item</Button>
          <Button>Change label</Button>
          <Button kind="quiet">Couldn't check this</Button>
          <Button disabled>Finish report</Button>
        </div>
      </section>
      <section>
        <h2>Entering a rating</h2>
        <div className="design__phone">
          <RoomNav
            rooms={[
              { room: 'Entrance', done: 3, total: 3 },
              { room: 'Kitchen', done: 2, total: 6 },
              { room: 'Bathroom', done: 0, total: 5 },
              { room: 'Bedroom', done: 0, total: 5 },
            ]}
            current={room}
            onChoose={setRoom}
          />
          <RatingPicker name="design-example" value={rating} onChange={setRating} />
        </div>
      </section>
      <section>
        <h2>Item with photos</h2>
        <Panel>
          <ItemHeader item={example}>
            <LabelTag kind="damage" />
          </ItemHeader>
          <PhotoPair item={example} />
        </Panel>
      </section>
      <section>
        <h2>Messages</h2>
        <div className="design__stack">
          <Banner>Something useful to know.</Banner>
          <Banner kind="problem" action={<Button>Try again</Button>}>
            What went wrong, and what to do next.
          </Banner>
        </div>
      </section>
    </div>
  );
}
