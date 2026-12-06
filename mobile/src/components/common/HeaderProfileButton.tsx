import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Crown, HelpCircle, User } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { useAuth } from '../../contexts/AuthContext';
import { useCampaign } from '../../contexts/CampaignContext';
import { useTutorial } from '../../contexts/TutorialContext';
import { SpotlightTarget } from '../tutorial/SpotlightTarget';
import type { TutorialTourId } from '../../lib/tutorial-tours';

interface HeaderProfileButtonProps {
  tourId?: TutorialTourId;
  profileTargetId?: string;
}

export const HeaderProfileButton: React.FC<HeaderProfileButtonProps> = ({
  tourId,
  profileTargetId,
}) => {
  const navigation = useNavigation<any>();
  const { role, activeMode } = useAuth();
  const { hasJoinedLongCampaign, canAccessCharacterSheet } = useCampaign();
  const { startTour } = useTutorial();
  const isGmActive = (role === 'gm' || role === 'admin') && activeMode === 'gm';

  const handleOpenTour = () => {
    if (!tourId) return;
    startTour(tourId, {
      force: true,
      flags: {
        hasJoinedLongCampaign,
        canAccessCharacterSheet,
        isGmOrAdmin: role === 'gm' || role === 'admin',
      },
    });
  };

  const profileButton = (
    <TouchableOpacity
      style={styles.button}
      onPress={() => navigation.navigate('Account')}
      activeOpacity={0.78}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={isGmActive ? 'Apri Profilo Game Master' : 'Apri Profilo Giocatore'}
    >
      {isGmActive ? (
        <Crown size={15} color={colors.brassLight} />
      ) : (
        <User size={15} color={colors.brassLight} />
      )}
      <Text style={styles.label}>Profilo</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {tourId ? (
        <TouchableOpacity
          style={styles.helpButton}
          onPress={handleOpenTour}
          activeOpacity={0.78}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Apri guida interattiva della schermata"
        >
          <HelpCircle size={16} color={colors.brassLight} />
        </TouchableOpacity>
      ) : null}
      {profileTargetId ? (
        <SpotlightTarget id={profileTargetId}>{profileButton}</SpotlightTarget>
      ) : (
        profileButton
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 10,
  },
  helpButton: {
    minHeight: 38,
    minWidth: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.stoneSurface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  button: {
    minHeight: 38,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.stoneSurface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.brassDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  label: {
    color: colors.parchmentLight,
    fontSize: 12,
    fontWeight: '800',
  },
});

export default HeaderProfileButton;
