import { useRef, useState } from 'react';
import { Dimensions, type ViewInstance } from 'react-native';

/**
 * The keyboard's height counts from the bottom of the screen, which can sit below the page: under the safe
 * area on iOS, under the tab and navigation bars on Android. Put `ref` and `onLayout` on a view that stays in
 * place while the keyboard moves the page.
 */
export function useDistanceToScreenBottom() {
  const ref = useRef<ViewInstance>(null);
  const [distanceToScreenBottom, setDistanceToScreenBottom] = useState(0);
  const onLayout = () =>
    ref.current?.measureInWindow((_x, y, _width, height) =>
      setDistanceToScreenBottom(Math.max(0, Dimensions.get('screen').height - (y + height))),
    );
  return { ref, onLayout, distanceToScreenBottom };
}
