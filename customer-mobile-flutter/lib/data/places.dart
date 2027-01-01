import 'package:geolocator/geolocator.dart';

import 'api.dart';

final _mobile = RegExp(r'^[6-9][0-9]{9}$');
bool isMobile(String text) => _mobile.hasMatch(text.trim());

/// Where the phone is now, asking for permission when needed.
Future<({String latitude, String longitude})> phoneLocation() async {
  if (!await Geolocator.isLocationServiceEnabled()) {
    throw const ApiError('Turn on your phone location first.');
  }
  var permission = await Geolocator.checkPermission();
  if (permission == LocationPermission.denied) {
    permission = await Geolocator.requestPermission();
  }
  if (permission == LocationPermission.denied ||
      permission == LocationPermission.deniedForever) {
    throw const ApiError(
      'Allow location access, then tap Use my location to continue.',
    );
  }
  final Position at;
  try {
    at = await Geolocator.getCurrentPosition().timeout(
      const Duration(seconds: 20),
    );
  } catch (_) {
    throw const ApiError(
      'Your location could not be found. Step near a window or outside and try again.',
    );
  }
  return (
    latitude: at.latitude.toStringAsFixed(7),
    longitude: at.longitude.toStringAsFixed(7),
  );
}
